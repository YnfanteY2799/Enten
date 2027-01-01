//! App lock (F33 / F90): Argon2id PIN in the keychain, wrong-try pause in `lock.json`.
//!
//! Contract: `docs/reference/security-lock.md`, `docs/reference/ipc.md` § App lock.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use argon2::password_hash::{PasswordHasher, PasswordVerifier, phc::PasswordHash};
use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::clock;
use crate::error::IpcError;
use crate::keychain;
use crate::settings::SettingsStore;

const KEYCHAIN_REF: &str = "enten:lock";
const EVENT_CHANGED: &str = "enten:lock-changed";
/// Long enough to type and confirm a new PIN. Walking away after Hello does not leave the reset armed.
const BYPASS_TTL_MS: u64 = 120_000;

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
    // 0.6: salt is generated inside hash_password (getrandom).
    argon2()
        .hash_password(pin.as_bytes())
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
    clock::since_epoch().as_millis() as u64
}

fn validate_pin(pin: &str) -> Result<(), IpcError> {
    if pin.len() == 4 && pin.bytes().all(|b| b.is_ascii_digit()) {
        return Ok(());
    }
    Err(IpcError::new("invalid_pin", "PIN must be exactly 4 digits"))
}

/// The longest wait after wrong PINs.
const MOST_WAIT_S: u64 = 900;

/// Wait after the Nth wrong try (N ≥ 5): 30 s × 2^(N-5), capped at 15 min.
fn wait_secs_for_try(wrong_tries: u32) -> u64 {
    if wrong_tries < 5 {
        return 0;
    }
    let exp = (wrong_tries - 5).min(5);
    (30u64 << exp).min(MOST_WAIT_S)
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
    /// The same end, on a clock that nobody can set. It is not written: after a restart the time above is all there is.
    #[serde(skip)]
    wait_until: Option<Instant>,
}

struct Inner {
    locked: bool,
    /// Mirrors the keychain entry so status and OS triggers do not read the credential store.
    enabled: bool,
    file: LockFile,
    /// Forgot recovery: `lock_set_pin` may replace the PIN until this instant.
    os_bypass_until_ms: Option<u64>,
    /// The hidden categories are shown (D-93). Unlocking does not show them, and locking takes them away again.
    revealed: bool,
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
        let (file, missing) = load_lock_file(&path)?;
        // A corrupt file is "missing" for recovery, but leaving it on disk warns on every later boot.
        if missing && path.exists() {
            let _ = Self::persist(&path, &LockFile::default());
        }
        let had_pin = keychain::get(KEYCHAIN_REF).await?.is_some();

        // Forgot recovery (§1.4): user deleted lock.json (or it no longer parses) while a PIN
        // remained → turn lock off and clear tracker tokens. Source secrets are untouched.
        if missing && had_pin {
            tracing::warn!(
                "lock.json missing or unreadable with a PIN still in the keychain; clearing app lock + tracker tokens"
            );
            keychain::delete(KEYCHAIN_REF).await?;
            clear_tracker_tokens().await;
            let _ = settings.set(json!({ "security": { "lock": false } })).await;
            let _ = Self::persist(&path, &LockFile::default());
            return Ok(Self::with(path, LockFile::default(), false, false));
        }

        let flags = flags_from_settings(settings).await?;
        let locked = had_pin && flags.lock_on_start;
        Ok(Self::with(path, file, had_pin, locked))
    }

    fn with(path: PathBuf, file: LockFile, enabled: bool, locked: bool) -> Self {
        Self {
            path,
            inner: Mutex::new(Inner {
                locked,
                enabled,
                file,
                os_bypass_until_ms: None,
                revealed: false,
            }),
            verify: Arc::new(tokio::sync::Mutex::new(())),
        }
    }

    /// One that is locked, or not, for the tests of what it guards.
    #[cfg(test)]
    pub(crate) fn held(locked: bool) -> Self {
        Self::with(PathBuf::new(), LockFile::default(), locked, locked)
    }

    pub fn require_unlocked(&self) -> Result<(), IpcError> {
        let inner = self.inner.lock().expect("lock poisoned");
        if inner.locked {
            return Err(IpcError::new("locked", "Enten is locked"));
        }
        Ok(())
    }

    pub fn has_pin(&self) -> bool {
        self.inner.lock().expect("lock poisoned").enabled
    }

    /// Windows Hello can be asked in place of the PIN.
    pub async fn asks_hello(&self, settings: &SettingsStore) -> Result<bool, IpcError> {
        Ok(flags_from_settings(settings).await?.passkey)
    }

    /// The hidden categories are out of sight. Never without a PIN: nothing could show them again.
    pub fn veils(&self) -> bool {
        let inner = self.inner.lock().expect("lock poisoned");
        inner.enabled && (inner.locked || !inner.revealed)
    }

    /// Shows the hidden categories, with the PIN or, without one here, Windows Hello. A wrong PIN counts as it does on the lock screen.
    pub async fn reveal(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        pin: Option<&str>,
    ) -> Result<(), IpcError> {
        if !self.has_pin() {
            return Ok(());
        }
        let _flight = if let Some(pin) = pin {
            validate_pin(pin)?;
            let flight = self.verify.clone().lock_owned().await;
            self.verify_while_held(pin).await?;
            flight
        } else {
            if !self.asks_hello(settings).await? {
                return Err(IpcError::new(
                    "not_verified",
                    "Windows Hello is turned off in Settings.",
                ));
            }
            let app = app.clone();
            let asked = tauri::async_runtime::spawn_blocking(move || {
                crate::lock_os::verify_user(&app, "Show the hidden categories", false)
            });
            match asked.await {
                Ok(crate::lock_os::VerifyOutcome::Verified) => {}
                Ok(crate::lock_os::VerifyOutcome::Failed(reason)) => {
                    return Err(IpcError::new("not_verified", reason));
                }
                Err(_) => return Err(IpcError::new("not_verified", "OS verify worker failed.")),
            }
            self.verify.clone().lock_owned().await
        };
        self.clear_tries().await;
        let mut inner = self.inner.lock().expect("lock poisoned");
        // It can have locked while Hello asked.
        if inner.locked {
            return Err(IpcError::new("locked", "Enten is locked"));
        }
        inner.revealed = true;
        Ok(())
    }

    pub fn conceal(&self) {
        self.inner.lock().expect("lock poisoned").revealed = false;
    }

    /// Drop a Forgot bypass. Holds `verify` so it cannot land between `set_pin`'s check and its write.
    pub async fn clear_bypass(&self) {
        let _flight = self.verify.clone().lock_owned().await;
        self.inner.lock().expect("lock poisoned").os_bypass_until_ms = None;
    }

    /// Temp file, fsync, then rename, so a crash cannot leave a half-written `lock.json` that refuses to boot.
    fn persist(path: &Path, file: &LockFile) -> Result<(), IpcError> {
        let text = serde_json::to_string_pretty(file).map_err(io)?;
        let tmp = path.with_file_name("lock.json.tmp");
        {
            let mut out = std::fs::File::create(&tmp).map_err(io)?;
            out.write_all(text.as_bytes()).map_err(io)?;
            out.sync_all().map_err(io)?;
        }
        std::fs::rename(&tmp, path).map_err(io)
    }

    /// `sync_all` stays off the async worker. Caller holds `verify`, so a failed write can roll memory back.
    async fn persist_blocking(path: &Path, file: &LockFile) -> Result<(), IpcError> {
        let path = path.to_owned();
        let file = file.clone();
        match tokio::task::spawn_blocking(move || Self::persist(&path, &file)).await {
            Ok(result) => result,
            Err(_) => Err(IpcError::new("io", "lock file worker failed.")),
        }
    }

    /// For an unlock: clears the pause, and writes it when it can. The right PIN opens Enten also when `lock.json` cannot
    /// be written, with a full disk for example. The file then says the old count until the next write.
    async fn clear_tries(&self) {
        let snapshot = {
            let mut inner = self.inner.lock().expect("lock poisoned");
            inner.file.wrong_tries = 0;
            inner.file.wait_until_ms = None;
            inner.file.wait_until = None;
            inner.file.clone()
        };
        if let Err(e) = Self::persist_blocking(&self.path, &snapshot).await {
            tracing::warn!(error = %e, "lock.json was not written after an unlock");
        }
    }

    /// For a new PIN: clears the pause and writes it. Rolls the in-memory copy back if the write fails.
    async fn write_cleared_tries(&self) -> Result<(), IpcError> {
        let (previous, snapshot) = {
            let mut inner = self.inner.lock().expect("lock poisoned");
            let previous = inner.file.clone();
            inner.file.wrong_tries = 0;
            inner.file.wait_until_ms = None;
            inner.file.wait_until = None;
            (previous, inner.file.clone())
        };
        if let Err(e) = Self::persist_blocking(&self.path, &snapshot).await {
            self.inner.lock().expect("lock poisoned").file = previous;
            return Err(e);
        }
        Ok(())
    }

    fn bypass_live(until_ms: Option<u64>) -> bool {
        match until_ms {
            Some(until) => until > now_ms(),
            None => false,
        }
    }

    fn emit_changed(app: &AppHandle, locked: bool) {
        let _ = app.emit(EVENT_CHANGED, LockChanged { locked });
        crate::library::settle_hidden_soon(app);
    }

    /// The wait that is left after wrong PINs. The file says when it ends by the clock of the computer, and anybody
    /// can set that one forward. So while Enten runs the wait is also counted on a clock that cannot be set, and the
    /// longer of the two holds. A clock that was set back cannot make it longer than the longest wait there is.
    fn wait_remaining_s(file: &LockFile) -> u32 {
        let by_the_clock = file.wait_until_ms.map_or(0, |until| {
            let left = until.saturating_sub(now_ms()).div_ceil(1000);
            left.min(MOST_WAIT_S)
        });
        let counted = file.wait_until.map_or(0, |until| {
            let left = until.saturating_duration_since(Instant::now());
            (left.as_millis() as u64).div_ceil(1000)
        });
        by_the_clock.max(counted) as u32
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

    /// Refresh `enabled` from the keychain. Returns true when a locked session was cleared because the PIN is gone.
    /// Minimize / system-lock hooks keep using the cache; status and `lock_now` call this so an external delete cannot lie forever.
    async fn sync_enabled_from_keychain(&self) -> Result<bool, IpcError> {
        let had = keychain::get(KEYCHAIN_REF).await?.is_some();
        let mut inner = self.inner.lock().expect("lock poisoned");
        let cleared = inner.locked && !had;
        inner.enabled = had;
        if !had {
            inner.locked = false;
            inner.os_bypass_until_ms = None;
        }
        Ok(cleared)
    }

    async fn status_inner(&self, settings: &SettingsStore) -> Result<LockStatus, IpcError> {
        let flags = flags_from_settings(settings).await?;
        let inner = self.inner.lock().expect("lock poisoned");
        Ok(LockStatus {
            enabled: inner.enabled,
            locked: inner.locked,
            wait_s: Self::wait_remaining_s(&inner.file),
            flags,
        })
    }

    pub async fn status(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
    ) -> Result<LockStatus, IpcError> {
        let cleared = self.sync_enabled_from_keychain().await?;
        if cleared {
            Self::emit_changed(app, false);
        }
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
            // Permit covers the hash and the keychain write, so disable/change cannot interleave.
            let _flight = self.verify.clone().lock_owned().await;
            let (enabled, bypass) = {
                let inner = self.inner.lock().expect("lock poisoned");
                (inner.enabled, Self::bypass_live(inner.os_bypass_until_ms))
            };
            if enabled && !bypass {
                return Err(IpcError::new(
                    "lock_on",
                    "a PIN is already set; use lock_change or lock_disable",
                ));
            }
            let hash = pin_worker(move || argon_hash(&pin)).await?;
            // File first. A failed write leaves the keychain unchanged, so a retry still works.
            self.write_cleared_tries().await?;
            keychain::set(KEYCHAIN_REF, &hash).await?;
            let mut inner = self.inner.lock().expect("lock poisoned");
            inner.os_bypass_until_ms = None;
            inner.enabled = true;
            // Setup / Forgot must not lock the session.
            inner.locked = false;
            inner.revealed = false;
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
        let pin = pin.to_owned();
        let locked = {
            let _flight = self.verify.clone().lock_owned().await;
            self.verify_while_held(old).await?;
            let hash = pin_worker(move || argon_hash(&pin)).await?;
            self.write_cleared_tries().await?;
            keychain::set(KEYCHAIN_REF, &hash).await?;
            let mut inner = self.inner.lock().expect("lock poisoned");
            inner.os_bypass_until_ms = None;
            inner.locked
        };
        Self::emit_changed(app, locked);
        self.status_inner(settings).await
    }

    pub async fn disable(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
        pin: &str,
    ) -> Result<LockStatus, IpcError> {
        validate_pin(pin)?;
        {
            let _flight = self.verify.clone().lock_owned().await;
            self.verify_while_held(pin).await?;
            keychain::delete(KEYCHAIN_REF).await?;
            let snapshot = {
                let mut inner = self.inner.lock().expect("lock poisoned");
                inner.locked = false;
                inner.enabled = false;
                inner.os_bypass_until_ms = None;
                inner.file = LockFile::default();
                inner.file.clone()
            };
            // The secret is already gone. A failed mirror write must not report failure and strand a retry.
            if let Err(e) = Self::persist_blocking(&self.path, &snapshot).await {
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
        {
            let _flight = self.verify.clone().lock_owned().await;
            self.verify_while_held(pin).await?;
            self.clear_tries().await;
            let mut inner = self.inner.lock().expect("lock poisoned");
            inner.locked = false;
            // A successful PIN unlock cancels a Forgot bypass that was never used.
            inner.os_bypass_until_ms = None;
        }
        Self::emit_changed(app, false);
        self.status_inner(settings).await
    }

    pub async fn lock_now(
        &self,
        app: &AppHandle,
        settings: &SettingsStore,
    ) -> Result<LockStatus, IpcError> {
        let cleared = self.sync_enabled_from_keychain().await?;
        if cleared {
            Self::emit_changed(app, false);
            return self.status_inner(settings).await;
        }
        let newly_locked = {
            let mut inner = self.inner.lock().expect("lock poisoned");
            if !inner.enabled {
                return Err(IpcError::new("lock_off", "App lock is off"));
            }
            if inner.locked {
                false
            } else {
                inner.locked = true;
                inner.revealed = false;
                true
            }
        };
        if !newly_locked {
            return self.status_inner(settings).await;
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
        {
            let inner = self.inner.lock().expect("lock poisoned");
            if !inner.enabled || inner.locked {
                return Ok(());
            }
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
        self.require_unlocked()?;
        let mut flags = flags_from_settings(settings).await?;
        flags.merge_patch(&patch);
        settings.set(json!({ "security": flags.to_json() })).await?;
        crate::lock_os::apply_secure_screen(app, flags.secure_screen);
        self.status_inner(settings).await
    }

    /// Windows Hello / OS consent.
    ///
    /// - `unlock`: clear the lock after verify (lock screen).
    /// - still locked, and the call started locked: arm Forgot → `lock_set_pin` for `BYPASS_TTL_MS`.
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
            let enabled = self.inner.lock().expect("lock poisoned").enabled;
            if !enabled {
                return Err(IpcError::new("lock_off", "App lock is off"));
            }
        }

        let locked_at_start = self.inner.lock().expect("lock poisoned").locked;
        // Unlock button: Hello only (PIN is the other path). Forgot / Settings probe: CredUI fallback.
        let password_fallback = !unlock;
        let message = if unlock {
            "Unlock Enten".to_string()
        } else if locked_at_start {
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

        // After the dialog: take the same permit as a PIN guess so a wrong try cannot
        // rewrite the counter once Hello has cleared it.
        let _flight = self.verify.clone().lock_owned().await;
        if unlock {
            self.clear_tries().await;
            {
                let mut inner = self.inner.lock().expect("lock poisoned");
                inner.locked = false;
                inner.os_bypass_until_ms = None;
            }
            Self::emit_changed(app, false);
        } else {
            let mut inner = self.inner.lock().expect("lock poisoned");
            // A PIN unlock during the dialog, or a Settings probe, must not arm a reset.
            if locked_at_start && inner.locked {
                inner.os_bypass_until_ms = Some(now_ms().saturating_add(BYPASS_TTL_MS));
            }
        }
        Ok(OsVerifyResult {
            ok: true,
            reason: None,
        })
    }

    /// Caller holds `verify` for the whole mutation that follows a successful guess.
    async fn verify_while_held(&self, pin: &str) -> Result<(), IpcError> {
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
        let (previous, snapshot, tries, wait) = {
            let mut inner = self.inner.lock().expect("lock poisoned");
            let previous = inner.file.clone();
            inner.file.wrong_tries = inner.file.wrong_tries.saturating_add(1);
            let tries = inner.file.wrong_tries;
            let wait = wait_secs_for_try(tries);
            if wait > 0 {
                inner.file.wait_until_ms = Some(now_ms() + wait * 1000);
                inner.file.wait_until = Some(Instant::now() + Duration::from_secs(wait));
            }
            (previous, inner.file.clone(), tries, wait)
        };
        if let Err(e) = Self::persist_blocking(&self.path, &snapshot).await {
            self.inner.lock().expect("lock poisoned").file = previous;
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

fn io(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("io", e.to_string())
}

/// `(file, missing)`. A file that does not parse is missing: same recovery as a deleted `lock.json`.
fn load_lock_file(path: &Path) -> Result<(LockFile, bool), IpcError> {
    match std::fs::read_to_string(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok((LockFile::default(), true)),
        Err(e) => Err(io(e)),
        Ok(text) => match serde_json::from_str::<LockFile>(&text) {
            Ok(file) => Ok((file, false)),
            Err(e) => {
                tracing::warn!(error = %e, "lock.json is unreadable; treating it as missing");
                Ok((LockFile::default(), true))
            }
        },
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

/// Search, torrent, and intake pushes stay off the locked webview.
/// No `LockService` (unit tests, before setup) still emits.
pub fn library_events_allowed(app: &AppHandle) -> bool {
    match app.try_state::<LockService>() {
        Some(lock) => lock.require_unlocked().is_ok(),
        None => true,
    }
}

// —— Commands ———————————————————————————————————————————————————————————————

#[tauri::command]
pub async fn lock_status(
    app: AppHandle,
    lock: State<'_, LockService>,
    settings: State<'_, SettingsStore>,
) -> Result<LockStatus, IpcError> {
    lock.status(&app, &settings).await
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

#[tauri::command]
pub async fn lock_clear_bypass(lock: State<'_, LockService>) -> Result<(), IpcError> {
    lock.clear_bypass().await;
    Ok(())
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
        let hash = argon2().hash_password(b"1234").expect("hash").to_string();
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
            more: Default::default(),
        };
        let settings = SettingsStore::new(settings_path, folders);
        let _ = settings.get().await.expect("settings");

        let lock = LockService {
            path: path.clone(),
            inner: Mutex::new(Inner {
                locked: false,
                enabled: true,
                file: LockFile::default(),
                os_bypass_until_ms: None,
                revealed: false,
            }),
            verify: Arc::new(tokio::sync::Mutex::new(())),
        };

        // No AppHandle in unit test — call hash path directly.
        let hash = argon2().hash_password(b"4242").expect("hash").to_string();
        keychain::set(KEYCHAIN_REF, &hash).await.expect("set");
        assert!(lock.verify_while_held("4242").await.is_ok());
        assert!(lock.verify_while_held("0000").await.is_err());
        keychain::delete(KEYCHAIN_REF).await.expect("delete");
    }

    #[tokio::test]
    async fn an_unlock_does_not_need_the_file() {
        let dir = tempdir().expect("tmp");
        // No such folder: nothing can be written there.
        let path = dir.path().join("gone").join("lock.json");
        let tried = LockFile {
            wrong_tries: 3,
            ..LockFile::default()
        };
        let lock = LockService::with(path, tried, true, true);
        // A new PIN still asks for it, and leaves the count as it was.
        assert!(lock.write_cleared_tries().await.is_err());
        assert_eq!(lock.inner.lock().unwrap().file.wrong_tries, 3);
        lock.clear_tries().await;
        assert_eq!(lock.inner.lock().unwrap().file.wrong_tries, 0);
    }

    #[test]
    fn a_clock_that_was_set_does_not_change_the_wait() {
        let waits = |by_the_clock: Option<u64>, counted: Option<Duration>| {
            LockService::wait_remaining_s(&LockFile {
                wrong_tries: 5,
                wait_until_ms: by_the_clock,
                wait_until: counted.map(|left| Instant::now() + left),
            })
        };
        assert_eq!(waits(None, None), 0);
        // Set forward: the time of the file is over, the counted one is not.
        let past = now_ms() - 1000;
        let counted = waits(Some(past), Some(Duration::from_secs(30)));
        assert!((29..=30).contains(&counted), "{counted}");
        // Set back by a day: never longer than the longest wait.
        let far = now_ms() + 86_400_000;
        assert_eq!(waits(Some(far), Some(Duration::from_secs(30))), 900);
        // After a restart the file is all there is.
        let after = waits(Some(now_ms() + 60_000), None);
        assert!((59..=60).contains(&after), "{after}");
    }

    #[test]
    fn hidden_categories_follow_the_lock() {
        // No PIN: nothing could show them again, so they are never hidden.
        assert!(!LockService::held(false).veils());
        let lock = LockService::held(true);
        assert!(lock.veils());
        // Unlocking is not showing.
        lock.inner.lock().unwrap().locked = false;
        assert!(lock.veils());
        lock.inner.lock().unwrap().revealed = true;
        assert!(!lock.veils());
        lock.inner.lock().unwrap().locked = true;
        assert!(lock.veils());
        lock.inner.lock().unwrap().locked = false;
        lock.conceal();
        assert!(lock.veils());
    }
}
