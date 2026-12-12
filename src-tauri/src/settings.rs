use std::num::NonZeroU32;
use std::path::{Path, PathBuf};
use std::process;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

use crate::error::IpcError;

/// Typed `settings.json`. `deny_unknown_fields` enforces `additionalProperties: false` from `settings.schema.json`.
/// Sections we do not type yet are kept as JSON objects so round-trips do not drop them.
/// ponytail: serde checks types, enums and unknown keys. The only range check is `maxActive >= 1` (NonZeroU32).
/// Ceiling: no other range or pattern checks. Upgrade path: a JSON Schema validator crate.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub schema: u32,
    pub setup_done: bool,
    pub mode: Mode,
    pub theme: Theme,
    pub sidebar: Sidebar,
    pub locale: String,
    pub folders: Folders,
    pub safety: Safety,
    pub downloads: Downloads,
    #[serde(default)]
    pub bandwidth: Map<String, Value>,
    #[serde(default)]
    pub player: Map<String, Value>,
    #[serde(default)]
    pub reader: Map<String, Value>,
    #[serde(default)]
    pub notifications: Map<String, Value>,
    pub updates: Updates,
    pub nsfw_sources: bool,
    #[serde(default)]
    pub accessibility: Map<String, Value>,
    #[serde(default)]
    pub calendar: Map<String, Value>,
    #[serde(default)]
    pub catchup: Map<String, Value>,
    #[serde(default)]
    pub compatibility: Map<String, Value>,
    #[serde(default)]
    pub filing: Map<String, Value>,
    #[serde(default)]
    pub image_search: Map<String, Value>,
    #[serde(default)]
    pub intake: Map<String, Value>,
    #[serde(default)]
    pub journal: Map<String, Value>,
    #[serde(default)]
    pub party: Map<String, Value>,
    #[serde(default)]
    pub prefetch: Map<String, Value>,
    #[serde(default)]
    pub profiles: Map<String, Value>,
    #[serde(default)]
    pub recommendations: Map<String, Value>,
    #[serde(default)]
    pub remote: Map<String, Value>,
    #[serde(default)]
    pub security: Map<String, Value>,
    #[serde(default)]
    pub source_audit: Map<String, Value>,
    #[serde(default)]
    pub spoilers: Map<String, Value>,
    #[serde(default)]
    pub stats: Map<String, Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Anime,
    Manga,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Theme {
    pub base: ThemeBase,
    pub palette: Palette,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeBase {
    Light,
    Dark,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Palette {
    Shu,
    Ai,
    Matcha,
    Sakura,
    Kinzumi,
    Jazz,
    JazzNight,
    Tokyo,
    TokyoJazz,
    TokyoNight,
    TokyoJazzNight,
    Frieren,
    FrierenNight,
    Journey,
    JourneyNight,
    Akira,
    AkiraNight,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sidebar {
    Expanded,
    Collapsed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Folders {
    pub anime: String,
    pub manga: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Safety {
    pub level: SafetyLevel,
    pub scan_enabled: bool,
    pub blocklist_urls: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SafetyLevel {
    Strict,
    Balanced,
    Off,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Downloads {
    pub max_active: NonZeroU32,
    pub seed_ratio: f64,
    pub seed_hours: f64,
    pub port: Option<u16>,
    pub upnp: bool,
    pub bind_interface: Option<String>,
    pub limit_down_kbps: Option<i64>,
    pub limit_up_kbps: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Updates {
    pub enabled: bool,
    pub channel: UpdateChannel,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Beta,
}

/// Owns `settings.json`.
///
/// `cache` holds the last good value. `file_gate` serialises every path that reads
/// then writes the file (cold `get`, recover, `set`), so two cold loads cannot share
/// one temp name or fight over renaming a corrupt file. A cache hit never takes the gate.
pub struct SettingsStore {
    path: PathBuf,
    folders: Folders,
    cache: Mutex<Option<Settings>>,
    file_gate: Mutex<()>,
}

impl SettingsStore {
    /// `folders` are the first-run defaults. They are only written when the file is created.
    pub fn new(path: PathBuf, folders: Folders) -> Self {
        Self {
            path,
            folders,
            cache: Mutex::new(None),
            file_gate: Mutex::new(()),
        }
    }

    /// Returns the saved settings. On first run this writes the defaults, so `settings.json` exists.
    pub async fn get(&self) -> Result<Settings, IpcError> {
        if let Some(settings) = self.cache.lock().await.as_ref() {
            return Ok(settings.clone());
        }
        let _gate = self.file_gate.lock().await;
        self.load_into_cache().await
    }

    /// Applies `patch` as an RFC 7386 merge patch, validates the result, writes it and returns it.
    pub async fn set(&self, patch: Value) -> Result<Settings, IpcError> {
        let _gate = self.file_gate.lock().await;
        let current = self.load_into_cache().await?;
        let mut value = serde_json::to_value(&current).map_err(|e| invalid(e.to_string()))?;
        merge(&mut value, patch);
        let settings = parse(value)?;
        write_atomic(&self.path, &settings).await?;
        *self.cache.lock().await = Some(settings.clone());
        Ok(settings)
    }

    /// Caller must hold `file_gate` when the cache might be empty (cold load writes the file).
    async fn load_into_cache(&self) -> Result<Settings, IpcError> {
        if let Some(settings) = self.cache.lock().await.as_ref() {
            return Ok(settings.clone());
        }
        let loaded = self.load().await?;
        *self.cache.lock().await = Some(loaded.clone());
        Ok(loaded)
    }

    async fn load(&self) -> Result<Settings, IpcError> {
        match tokio::fs::read_to_string(&self.path).await {
            Ok(text) => {
                let saved: Value = match serde_json::from_str(&text) {
                    Ok(value) => value,
                    Err(_) => return self.recover(Value::Null).await,
                };
                // A future app's file must stay untouched. A missing schema is an old/partial file and can be salvaged.
                if let Some(schema) = saved.get("schema").filter(|value| !value.is_null())
                    && schema.as_u64() != Some(1)
                {
                    return Err(invalid("settings.json schema must be 1"));
                }
                let mut value = defaults(&self.folders);
                merge(&mut value, saved.clone());
                match parse(value) {
                    Ok(settings) => Ok(settings),
                    Err(_) => self.recover(saved).await,
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                let settings = parse(defaults(&self.folders))?;
                write_atomic(&self.path, &settings).await?;
                Ok(settings)
            }
            Err(e) => Err(io(e)),
        }
    }

    /// Keeps the broken file as `settings.json.bad-<ms>`, then rebuilds from defaults plus every top-level key
    /// from the old file that still validates. Non-JSON files have no keys to salvage, so they get defaults only.
    async fn recover(&self, saved: Value) -> Result<Settings, IpcError> {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis());
        tokio::fs::rename(
            &self.path,
            self.path.with_extension(format!("json.bad-{stamp}")),
        )
        .await
        .map_err(io)?;

        let mut value = defaults(&self.folders);
        if let Value::Object(fields) = saved {
            for (key, field) in fields {
                let mut trial = value.clone();
                if let Value::Object(map) = &mut trial {
                    map.insert(key, field);
                }
                if parse(trial.clone()).is_ok() {
                    value = trial;
                }
            }
        }
        let settings = parse(value)?;
        write_atomic(&self.path, &settings).await?;
        Ok(settings)
    }
}

fn defaults(folders: &Folders) -> Value {
    json!({
        "schema": 1,
        "setupDone": false,
        "mode": "anime",
        "theme": { "base": "system", "palette": "shu" },
        "sidebar": "expanded",
        "locale": "en",
        "folders": folders,
        "safety": { "level": "balanced", "scanEnabled": true, "blocklistUrls": [] },
        "downloads": { "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": true },
        "bandwidth": {},
        "player": {},
        "reader": {},
        "notifications": {},
        "updates": { "enabled": true, "channel": "stable" },
        "nsfwSources": false,
        "accessibility": {},
        "calendar": {},
        "catchup": {},
        "compatibility": {},
        "filing": {},
        "imageSearch": {},
        "intake": {},
        "journal": {},
        "party": {},
        "prefetch": {},
        "profiles": {},
        "recommendations": {},
        "remote": {},
        "security": {},
        "sourceAudit": {},
        "spoilers": {},
        "stats": {}
    })
}

/// Validates by deserialising into `Settings`, then checks the schema version.
fn parse(value: Value) -> Result<Settings, IpcError> {
    let settings: Settings = serde_json::from_value(value).map_err(|e| invalid(e.to_string()))?;
    if settings.schema != 1 {
        return Err(invalid("settings.json schema must be 1"));
    }
    Ok(settings)
}

/// RFC 7386: objects merge key by key, `null` removes a key, anything else replaces the value.
fn merge(target: &mut Value, patch: Value) {
    match (target, patch) {
        (Value::Object(target), Value::Object(patch)) => {
            for (key, value) in patch {
                if value.is_null() {
                    target.remove(&key);
                } else {
                    merge(target.entry(key).or_insert(Value::Null), value);
                }
            }
        }
        (target, patch) => *target = patch,
    }
}

/// Writes a unique temp file, fsyncs it, then renames it over the real file, so a crash never leaves a half-written file.
async fn write_atomic(path: &Path, settings: &Settings) -> Result<(), IpcError> {
    let text = serde_json::to_string_pretty(settings).map_err(|e| invalid(e.to_string()))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let tmp = path.with_extension(format!("json.tmp-{}-{stamp}", process::id()));
    let mut file = tokio::fs::File::create(&tmp).await.map_err(io)?;
    file.write_all(text.as_bytes()).await.map_err(io)?;
    file.sync_all().await.map_err(io)?;
    tokio::fs::rename(&tmp, path).await.map_err(io)
}

fn invalid(message: impl Into<String>) -> IpcError {
    IpcError {
        code: "settings_invalid".into(),
        message: message.into(),
        details: None,
    }
}

fn io(e: std::io::Error) -> IpcError {
    IpcError {
        code: "settings_io".into(),
        message: e.to_string(),
        details: None,
    }
}
