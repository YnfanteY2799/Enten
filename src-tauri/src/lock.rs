//! App lock (F33 / F90): Argon2id PIN in the keychain, wrong-try pause in `lock.json`.
//!
//! Contract: `docs/reference/security-lock.md`, `docs/reference/ipc.md` § App lock.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use argon2::password_hash::{
    PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng,
};
use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::IpcError;
use crate::keychain;
use crate::settings::SettingsStore;

const KEYCHAIN_REF: &str = "enten:lock";
const EVENT_CHANGED: &str = "enten:lock-changed";

/// Why an OS hook asked to lock (minimise vs session lock / sleep).
#[derive(Debug, Clone, Copy)]
pub enum LockTrigger {
    Minimize,
    SystemLock,
}

/// Argon2id: m = 64 MiB, t = 3, p = 1 (security-lock.md §1.5). p stays 1 so a guess uses one core.
fn argon2() -> Argon2<'static> {
    let params = Params::new(64 * 1024, 3, 1, None).expect("argon2 params");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

const AUTO_LOCK_VALUES: [&str; 5] = ["30s", "1", "5", "15", "never"];

fn argon_hash(pin: &str) -> Result<String, IpcError> {
    let salt = SaltString::generate(&mut OsRng);
    argon2()
        .hash_password(pin.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| IpcError::new("lock", e.to_string()))
}

fn argon_matches(pin: &str, stored: &str) -> Result<bool, IpcError> {
    let parsed = PasswordHash::new(stored).map_err(|e| IpcError::new("lock", e.to_string()))?;
    Ok(argon2().verify_password(pin.as_bytes(), &parsed).is_ok())
}

/// Argon2 is ~64 MiB and hundreds of ms. Keep it off the async worker.
async fn pin_worker<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, IpcError> + Send + 'static,
) -> Result<T, IpcError> {
    match tokio::task::spawn_blocking(work).await {
        Ok(result) => result,
        Err(_) => Err(IpcError::new("lock", "PIN worker failed.")),
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn validate_pin(pin: &str) -> Result<(), IpcError> {
    if pin.len() == 4 && pin.bytes().all(|b| b.is_ascii_digit()) {
        return Ok(());
    }
    Err(IpcError::new("invalid_pin", "PIN must be exactly 4 digits"))
}

/// Wait after the Nth wrong try (N ≥ 5): 30 s × 2^(N-5), capped at 15 min.
fn wait_secs_for_try(wrong_tries: u32) -> u64 {
    if wrong_tries < 5 {
        return 0;
    }
    let exp = (wrong_tries - 5).min(5);
    (30u64 << exp).min(900)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockFlags {
    pub auto_lock: String,
    pub lock_on_start: bool,
    pub lock_on_minimize: bool,
    pub lock_on_system_lock: bool,
    pub passkey: bool,
    pub secure_screen: bool,
}

impl Default for LockFlags {
    fn default() -> Self {
        Self {
            auto_lock: "5".into(),
            lock_on_start: true,
            lock_on_minimize: false,
            lock_on_system_lock: true,
            passkey: true,
            secure_screen: true,
        }
    }
}

impl LockFlags {
    /// `autoLock = "start"` is the old file shape: lock at launch, no idle timer.
    /// Any other string outside the closed set is ignored.
    fn apply_bag(&mut self, bag: &Map<String, Value>) {
        if let Some(v) = bag.get("autoLock").and_then(|v| v.as_str()) {
            if v == "start" {
                self.lock_on_start = true;
                self.auto_lock = "never".into();
            } else if AUTO_LOCK_VALUES.contains(&v) {
                self.auto_lock = v.into();
            }
        }
        if let Some(v) = bag.get("lockOnStart").and_then(|v| v.as_bool()) {
            self.lock_on_start = v;
        }
        if let Some(v) = bag.get("lockOnMinimize").and_then(|v| v.as_bool()) {
            self.lock_on_minimize = v;
        }
        if let Some(v) = bag.get("lockOnSystemLock").and_then(|v| v.as_bool()) {
            self.lock_on_system_lock = v;
        }
        if let Some(v) = bag.get("passkey").and_then(|v| v.as_bool()) {
            self.passkey = v;
        }
        if let Some(v) = bag.get("secureScreen").and_then(|v| v.as_bool()) {
            self.secure_screen = v;
        }
    }

    fn from_security(bag: &Map<String, Value>) -> Self {
        let mut flags = Self::default();
        flags.apply_bag(bag);
        flags
    }

    fn merge_patch(&mut self, patch: &Map<String, Value>) {
        self.apply_bag(patch);
    }

    fn to_json(&self) -> Value {
        json!({
            "autoLock": self.auto_lock,
            "lockOnStart": self.lock_on_start,
            "lockOnMinimize": self.lock_on_minimize,
            "lockOnSystemLock": self.lock_on_system_lock,
            "passkey": self.passkey,
            "secureScreen": self.secure_screen,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockStatus {
    pub enabled: bool,
    pub locked: bool,
    pub wait_s: u32,
    pub flags: LockFlags,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LockChanged {
    locked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct LockFile {
    wrong_tries: u32,
    #[serde(default)]
    wait_until_ms: Option<u64>,
}

struct Inner {
    locked: bool,
    file: LockFile,
    /// Forgot-PIN OS verify: the next `lock_set_pin` may replace the PIN. Cleared on that call or on unlock.
    os_bypass: bool,
}

/// Process-wide lock state. PIN hash lives in the keychain; try counter in `lock.json`.
pub struct LockService {
    path: PathBuf,
    inner: Mutex<Inner>,
    /// One Argon2 at a time. Owned guard so the permit stays held across the hash await.
    verify: Arc<tokio::sync::Mutex<()>>,
}

impl LockService {
    pub async fn open(path: PathBuf, settings: &SettingsStore) -> Result<Self, IpcError> {
        let missing = !path.exists();
        let file = read_lock_file(&path)?;
        let had_pin = keychain::get(KEYCHAIN_REF).await?.is_some();

        // Forgot recovery (§1.4): user deleted lock.json while a PIN remained → turn lock off
        // and clear tracker tokens (connect again). Source secrets are untouched.
        if missing && had_pin {
            tracing::warn!(
                "lock.json missing with a PIN still in the keychain; clearing app lock + tracker tokens"
            );
            keychain::delete(KEYCHAIN_REF).await?;
            clear_tracker_tokens().await;
            let _ = settings.set(json!({ "security": { "lock": false } })).await;
            return Ok(Self {
                path,
                inner: Mutex::new(Inner {
                    locked: false,
                    file: LockFile::default(),
                    os_bypass: false,
                }),
                verify: Arc::new(tokio::sync::Mutex::new(())),
            });
        }

        let flags = flags_from_settings(settings).await?;
        let locked = had_pin && flags.lock_on_start;
        Ok(Self {
            path,
            inner: Mutex::new(Inner {
                locked,
                file,
                os_bypass: false,
            }),
            verify: Arc::new(tokio::sync::Mutex::new(())),
        })
    }

    pub fn require_unlocked(&self) -> Result<(), IpcError> {
        let inner = self.inner.lock().expect("lock poisoned");
        if inner.locked {
            return Err(IpcError::new("locked", "Enten is locked"));
        }
        Ok(())
    }

    /// Temp file, fsync, then rename, so a crash cannot leave a half-written `lock.json` that refuses to boot.
    fn persist(path: &Path, file: &LockFile) -> Result<(), IpcError> {
        let text =
            serde_json::to_string_pretty(file).map_err(|e| IpcError::new("io", e.to_string()))?;
        let tmp = path.with_file_name("lock.json.tmp");
        {
            let mut out =
                std::fs::File::create(&tmp).map_err(|e| IpcError::new("io", e.to_string()))?;
            out.write_all(text.as_bytes())
                .map_err(|e| IpcError::new("io", e.to_string()))?;
            out.sync_all()
                .map_err(|e| IpcError::new("io", e.to_string()))?;
        }
        std::fs::rename(&tmp, path).map_err(|e| IpcError::new("io", e.to_string()))
    }

    /// Clears the pause on `file` and writes it. Rolls the in-memory copy back if the write fails.
    fn write_cleared_tries(path: &Path, inner: &mut Inner) -> Result<(), IpcError> {
        let previous = inner.file.clone();
        inner.file.wrong_tries = 0;
        inner.file.wait_until_ms = None;
        if let Err(e) = Self::persist(path, &inner.file) {
            inner.file = previous;
            return Err(e);
        }
        Ok(())
    }

    fn emit_changed(app: &AppHandle, locked: bool) {
        let _ = app.emit(EVENT_CHANGED, LockChanged { locked });
    }

    fn wait_remaining_s(file: &LockFile) -> u32 {
        let Some(until) = file.wait_until_ms else {
            return 0;
        };
        let now = now_ms();
        if until <= now {
            return 0;
        }
        ((until - now + 999) / 1000) as u32
    }

    fn wrong_secret(tries_left: u32) -> IpcError {
        IpcError {
            code: "wrong_secret".into(),
            message: "That's not it. Try again.".into(),
            details: Some(json!({ "triesLeft": tries_left })),
        }
    }

    fn wait_error(seconds: u32) -> IpcError {
        IpcError {
            code: "wait".into(),
            message: format!("Wait {seconds} s, then try again."),
            details: Some(json!({ "seconds": seconds })),
        }
    }

    async fn status_inner(&self, settings: &SettingsStore) -> Result<LockStatus, IpcError> {
        let enabled = keychain::get(KEYCHAIN_REF).await?.is_some();
        let flags = flags_from_settings(settings).await?;
        let inner = self.inner.lock().expect("lock poisoned");
        Ok(LockStatus {
            enabled,
            locked: inner.locked,
            wait_s: Self::wait_remaining_s(&inner.file),
            flags,
        })
    }

    pub async fn status(&self, settings: &SettingsStore) -> Result<LockStatus, IpcError> {
        self.status_inner(settings).await
    }

    pub async fn set_pin(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        pin: &str,
    ) -> Result<LockStatus, IpcError> {
        validate_pin(pin)?;
        let pin = pin.to_owned();
        {
            // Hold the permit across the hash so a concurrent guess cannot run a second Argon2.
            let _flight = self.verify.clone().lock_owned().await;
            let enabled = keychain::get(KEYCHAIN_REF).await?.is_some();
            let bypass = self.inner.lock().expect("lock poisoned").os_bypass;
            if enabled && !bypass {
                return Err(IpcError::new(
                    "lock_on",
                    "a PIN is already set; use lock_change or lock_disable",
                ));
            }
            let hash = pin_worker(move || argon_hash(&pin)).await?;
            {
                let mut inner = self.inner.lock().expect("lock poisoned");
                // File first. A failed write leaves the keychain unchanged, so a retry still works.
                Self::write_cleared_tries(&self.path, &mut inner)?;
            }
            keychain::set(KEYCHAIN_REF, &hash).await?;
            {
                let mut inner = self.inner.lock().expect("lock poisoned");
                inner.os_bypass = false;
                // Setup / Forgot must not lock the session.
                inner.locked = false;
            }
        }
        let _ = settings.set(json!({ "security": { "lock": true } })).await;
        Self::emit_changed(app, false);
        self.status_inner(settings).await
    }

    pub async fn change_pin(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        old: &str,
        pin: &str,
    ) -> Result<LockStatus, IpcError> {
        validate_pin(old)?;
        validate_pin(pin)?;
        self.verify_or_fail(old).await?;
        let pin = pin.to_owned();
        let hash = {
            let _flight = self.verify.clone().lock_owned().await;
            pin_worker(move || argon_hash(&pin)).await?
        };
        {
            let mut inner = self.inner.lock().expect("lock poisoned");
            Self::write_cleared_tries(&self.path, &mut inner)?;
        }
        keychain::set(KEYCHAIN_REF, &hash).await?;
        Self::emit_changed(app, self.inner.lock().expect("lock poisoned").locked);
        self.status_inner(settings).await
    }

    pub async fn disable(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        pin: &str,
    ) -> Result<LockStatus, IpcError> {
        validate_pin(pin)?;
        self.verify_or_fail(pin).await?;
        keychain::delete(KEYCHAIN_REF).await?;
        {
            let mut inner = self.inner.lock().expect("lock poisoned");
            inner.locked = false;
            inner.os_bypass = false;
            inner.file = LockFile::default();
            // The secret is already gone. A failed mirror write must not report failure and strand a retry.
            if let Err(e) = Self::persist(&self.path, &inner.file) {
                tracing::warn!(error = %e, "lock.json reset failed after the PIN was removed");
            }
        }
        let _ = settings.set(json!({ "security": { "lock": false } })).await;
        Self::emit_changed(app, false);
        self.status_inner(settings).await
    }

    pub async fn check(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        pin: &str,
    ) -> Result<LockStatus, IpcError> {
        validate_pin(pin)?;
        self.verify_or_fail(pin).await?;
        {
            let mut inner = self.inner.lock().expect("lock poisoned");
            Self::write_cleared_tries(&self.path, &mut inner)?;
            inner.locked = false;
            // A successful PIN unlock cancels a Forgot bypass that was never used.
            inner.os_bypass = false;
        }
        Self::emit_changed(app, false);
        self.status_inner(settings).await
    }

    pub async fn lock_now(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
    ) -> Result<LockStatus, IpcError> {
        let enabled = keychain::get(KEYCHAIN_REF).await?.is_some();
        if !enabled {
            return Err(IpcError::new("lock_off", "App lock is off"));
        }
        {
            let mut inner = self.inner.lock().expect("lock poisoned");
            inner.locked = true;
        }
        if let Some(sources) = app.try_state::<crate::sources::SourceEngine>() {
            sources.cancel_searches();
        }
        Self::emit_changed(app, true);
        self.status_inner(settings).await
    }

    /// Lock when the matching flag is on and a PIN is set. No-op otherwise (OS hooks).
    pub async fn lock_on_trigger(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        trigger: LockTrigger,
    ) -> Result<(), IpcError> {
        let enabled = keychain::get(KEYCHAIN_REF).await?.is_some();
        if !enabled {
            return Ok(());
        }
        let flags = flags_from_settings(settings).await?;
        let go = match trigger {
            LockTrigger::Minimize => flags.lock_on_minimize,
            LockTrigger::SystemLock => flags.lock_on_system_lock,
        };
        if !go {
            return Ok(());
        }
        let _ = self.lock_now(app, settings).await?;
        Ok(())
    }

    pub async fn set_flags(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        patch: Map<String, Value>,
    ) -> Result<LockStatus, IpcError> {
        let mut flags = flags_from_settings(settings).await?;
        flags.merge_patch(&patch);
        settings.set(json!({ "security": flags.to_json() })).await?;
        crate::lock_os::apply_secure_screen(app, flags.secure_screen);
        self.status_inner(settings).await
    }

    /// Windows Hello / OS consent.
    ///
    /// - `unlock`: clear the lock after verify (lock screen).
    /// - locked + not unlock: set `os_bypass` for Forgot → `lock_set_pin`.
    /// - unlocked + not unlock: probe only (Settings → Try Windows Hello).
    pub async fn os_verify(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        unlock: bool,
    ) -> Result<OsVerifyResult, IpcError> {
        if unlock {
            let flags = flags_from_settings(settings).await?;
            if !flags.passkey {
                return Ok(OsVerifyResult {
                    ok: false,
                    reason: Some("Passkey / Windows Hello is turned off in Settings.".into()),
                });
            }
            let enabled = keychain::get(KEYCHAIN_REF).await?.is_some();
            if !enabled {
                return Err(IpcError::new("lock_off", "App lock is off"));
            }
        }

        let locked = self.inner.lock().expect("lock poisoned").locked;
        // Unlock button: Hello only (PIN is the other path). Forgot / Settings probe: CredUI fallback.
        let password_fallback = !unlock;
        let message = if unlock {
            "Unlock Enten".to_string()
        } else if locked {
            "Confirm it's you to reset your Enten PIN".to_string()
        } else {
            "Verify it's you for Enten".to_string()
        };
        let app_for_prompt = app.clone();
        let outcome = tauri::async_runtime::spawn_blocking(move || {
            crate::lock_os::verify_user(&app_for_prompt, &message, password_fallback)
        })
        .await
        .unwrap_or(crate::lock_os::VerifyOutcome::Failed(
            "OS verify worker failed.".into(),
        ));
        let crate::lock_os::VerifyOutcome::Verified = outcome else {
            let reason = match outcome {
                crate::lock_os::VerifyOutcome::Failed(reason) => reason,
                crate::lock_os::VerifyOutcome::Verified => unreachable!(),
            };
            return Ok(OsVerifyResult {
                ok: false,
                reason: Some(reason),
            });
        };

        if unlock {
            {
                let mut inner = self.inner.lock().expect("lock poisoned");
                Self::write_cleared_tries(&self.path, &mut inner)?;
                inner.locked = false;
                inner.os_bypass = false;
            }
            Self::emit_changed(app, false);
        } else if locked {
            self.inner.lock().expect("lock poisoned").os_bypass = true;
        }
        Ok(OsVerifyResult {
            ok: true,
            reason: None,
        })
    }

    async fn verify_or_fail(&self, pin: &str) -> Result<(), IpcError> {
        let _flight = self.verify.clone().lock_owned().await;
        {
            let inner = self.inner.lock().expect("lock poisoned");
            let wait = Self::wait_remaining_s(&inner.file);
            if wait > 0 {
                return Err(Self::wait_error(wait));
            }
        }
        let stored = keychain::get(KEYCHAIN_REF)
            .await?
            .ok_or_else(|| IpcError::new("lock_off", "App lock is off"))?;
        let pin = pin.to_owned();
        let ok = pin_worker(move || argon_matches(&pin, &stored)).await?;
        if ok {
            return Ok(());
        }
        let mut inner = self.inner.lock().expect("lock poisoned");
        let previous = inner.file.clone();
        inner.file.wrong_tries = inner.file.wrong_tries.saturating_add(1);
        let tries = inner.file.wrong_tries;
        let wait = wait_secs_for_try(tries);
        if wait > 0 {
            inner.file.wait_until_ms = Some(now_ms() + wait * 1000);
        }
        if let Err(e) = Self::persist(&self.path, &inner.file) {
            inner.file = previous;
            return Err(e);
        }
        let tries_left = 5u32.saturating_sub(tries);
        if wait > 0 {
            return Err(Self::wait_error(wait as u32));
        }
        Err(Self::wrong_secret(tries_left))
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsVerifyResult {
    pub ok: bool,
    /// Shown in Settings when Hello fails / is cancelled.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

fn read_lock_file(path: &Path) -> Result<LockFile, IpcError> {
    match std::fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| IpcError::new("io", e.to_string())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(LockFile::default()),
        Err(e) => Err(IpcError::new("io", e.to_string())),
    }
}

/// `enten:sync:<service>:token` for the three MVP trackers (`0001_init` sync_accounts).
async fn clear_tracker_tokens() {
    for service in ["anilist", "mal", "kitsu"] {
        let _ = keychain::delete(&format!("enten:sync:{service}:token")).await;
    }
}

async fn flags_from_settings(settings: &SettingsStore) -> Result<LockFlags, IpcError> {
    let snap = settings.get().await?;
    Ok(LockFlags::from_security(&snap.security))
}

/// `security.secureScreen` for OS capture / curtain hooks.
pub async fn flags_secure_screen(settings: &SettingsStore) -> Result<bool, IpcError> {
    Ok(flags_from_settings(settings).await?.secure_screen)
}

// —— Commands ———————————————————————————————————————————————————————————————

#[tauri::command]
pub async fn lock_status(
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
) -> Result<LockStatus, IpcError> {
    lock.status(&settings).await
}

#[tauri::command]
pub async fn lock_set_pin(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
    pin: String,
) -> Result<LockStatus, IpcError> {
    lock.set_pin(&app, &settings, &pin).await
}

#[tauri::command]
pub async fn lock_change(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
    old: String,
    pin: String,
) -> Result<LockStatus, IpcError> {
    lock.change_pin(&app, &settings, &old, &pin).await
}

#[tauri::command]
pub async fn lock_disable(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
    pin: String,
) -> Result<LockStatus, IpcError> {
    lock.disable(&app, &settings, &pin).await
}

#[tauri::command]
pub async fn lock_check(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
    pin: String,
) -> Result<LockStatus, IpcError> {
    lock.check(&app, &settings, &pin).await
}

#[tauri::command]
pub async fn lock_now(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
) -> Result<LockStatus, IpcError> {
    lock.lock_now(&app, &settings).await
}

#[tauri::command]
pub async fn lock_set_flags(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
    patch: Map<String, Value>,
) -> Result<LockStatus, IpcError> {
    lock.set_flags(&app, &settings, patch).await
}

#[tauri::command]
pub async fn lock_os_verify(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
    unlock: Option<bool>,
) -> Result<OsVerifyResult, IpcError> {
    lock.os_verify(&app, &settings, unlock.unwrap_or(false))
        .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn wait_schedule_doubles_to_cap() {
        assert_eq!(wait_secs_for_try(4), 0);
        assert_eq!(wait_secs_for_try(5), 30);
        assert_eq!(wait_secs_for_try(6), 60);
        assert_eq!(wait_secs_for_try(7), 120);
        assert_eq!(wait_secs_for_try(10), 900);
        assert_eq!(wait_secs_for_try(20), 900);
    }

    #[test]
    fn argon2_round_trip() {
        let salt = SaltString::generate(&mut OsRng);
        let hash = argon2()
            .hash_password(b"1234", &salt)
            .expect("hash")
            .to_string();
        let parsed = PasswordHash::new(&hash).expect("parse");
        assert!(argon2().verify_password(b"1234", &parsed).is_ok());
        assert!(argon2().verify_password(b"9999", &parsed).is_err());
    }

    #[tokio::test]
    async fn set_check_disable_via_keychain() {
        let dir = tempdir().expect("tmp");
        let path = dir.path().join("lock.json");
        // SettingsStore needs a real path — build a minimal one.
        let settings_path = dir.path().join("settings.json");
        let folders = crate::settings::Folders {
            anime: dir.path().join("a").to_string_lossy().into(),
            manga: dir.path().join("m").to_string_lossy().into(),
        };
        let settings = SettingsStore::new(settings_path, folders);
        let _ = settings.get().await.expect("settings");

        let lock = LockService {
            path: path.clone(),
            inner: Mutex::new(Inner {
                locked: false,
                file: LockFile::default(),
                os_bypass: false,
            }),
            verify: Arc::new(tokio::sync::Mutex::new(())),
        };

        // No AppHandle in unit test — call hash path directly.
        let salt = SaltString::generate(&mut OsRng);
        let hash = argon2()
            .hash_password(b"4242", &salt)
            .expect("hash")
            .to_string();
        keychain::set(KEYCHAIN_REF, &hash).await.expect("set");
        assert!(lock.verify_or_fail("4242").await.is_ok());
        assert!(lock.verify_or_fail("0000").await.is_err());
        keychain::delete(KEYCHAIN_REF).await.expect("delete");
    }
}
