use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::types::{SourceMode, SourceType};
use crate::error::IpcError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub schema: u32,
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    pub version: String,
    #[serde(default)]
    pub min_app: Option<String>,
    pub mode: SourceMode,
    pub lang: String,
    #[serde(rename = "type")]
    pub type_: SourceType,
    #[serde(default)]
    pub nsfw: bool,
    pub endpoints: Endpoints,
    #[serde(default)]
    pub categories: Vec<Category>,
    #[serde(default)]
    pub settings: Vec<SettingDef>,
    #[serde(default)]
    pub fields: Option<Value>,
    #[serde(default)]
    pub pagination: Option<Value>,
    #[serde(default)]
    pub limits: Limits,
    #[serde(default)]
    pub capabilities: Vec<String>,
    #[serde(default)]
    pub permissions: Permissions,
    #[serde(default)]
    pub request: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Endpoints {
    pub base: String,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub rss: Option<String>,
    #[serde(default)]
    pub caps: Option<String>,
    #[serde(default)]
    pub details: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub mode: Option<SourceMode>,
    #[serde(default)]
    pub default: bool,
    #[serde(default)]
    pub kind: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingDef {
    pub key: String,
    pub label: String,
    #[serde(rename = "type")]
    pub type_: String,
    #[serde(default)]
    pub default: Option<Value>,
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub options: Option<Value>,
    #[serde(default)]
    pub help: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Limits {
    #[serde(default = "default_rps")]
    pub rps: f64,
    #[serde(default = "default_timeout", rename = "timeoutMs")]
    pub timeout_ms: u64,
    #[serde(default = "default_cache", rename = "cacheSec")]
    pub cache_sec: u64,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            rps: default_rps(),
            timeout_ms: default_timeout(),
            cache_sec: default_cache(),
        }
    }
}

fn default_rps() -> f64 {
    1.0
}
fn default_timeout() -> u64 {
    4000
}
fn default_cache() -> u64 {
    60
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Permissions {
    #[serde(default)]
    pub hosts: Vec<String>,
}

/// Parse + validate a source-manifest.v1 JSON document.
pub fn parse_manifest(json: &str) -> Result<Manifest, IpcError> {
    let value: Value = serde_json::from_str(json).map_err(|e| invalid(format!("invalid JSON: {e}")))?;
    validate_shape(&value)?;
    let manifest: Manifest =
        serde_json::from_value(value).map_err(|e| invalid(format!("manifest shape: {e}")))?;
    if manifest.schema != 1 {
        return Err(invalid("unsupported manifest schema version"));
    }
    if manifest.type_ == SourceType::Extension {
        return Err(fail(
            "unsupported_source",
            "WASM extension sources are not supported yet (Milestone 17)",
        ));
    }
    if matches!(manifest.type_, SourceType::Json | SourceType::Html) && manifest.fields.is_none() {
        return Err(invalid("json/html manifests require fields"));
    }
    if matches!(manifest.type_, SourceType::Json | SourceType::Html)
        && manifest.endpoints.search.is_none()
    {
        return Err(invalid("json/html manifests require endpoints.search"));
    }
    Ok(manifest)
}

fn validate_shape(value: &Value) -> Result<(), IpcError> {
    let obj = value
        .as_object()
        .ok_or_else(|| invalid("manifest must be an object"))?;
    for key in ["schema", "id", "name", "version", "mode", "lang", "type", "endpoints"] {
        if !obj.contains_key(key) {
            return Err(invalid(format!("missing required field `{key}`")));
        }
    }
    let type_ = obj.get("type").and_then(|v| v.as_str()).unwrap_or("");
    match type_ {
        "rss" | "torznab" | "json" | "html" | "extension" => {}
        other => {
            return Err(invalid(format!("unknown source type `{other}`")));
        }
    }
    Ok(())
}

impl Manifest {
    pub fn allow_hosts(&self) -> Vec<String> {
        if !self.permissions.hosts.is_empty() {
            return self.permissions.hosts.clone();
        }
        url::Url::parse(&self.endpoints.base)
            .ok()
            .and_then(|u| {
                let host = u.host_str()?.to_string();
                let with_port = match u.port() {
                    Some(p) => format!("{host}:{p}"),
                    None => host,
                };
                Some(vec![with_port])
            })
            .unwrap_or_default()
    }

    pub fn default_settings(&self) -> serde_json::Map<String, Value> {
        let mut out = serde_json::Map::new();
        for s in &self.settings {
            if let Some(v) = &s.default {
                out.insert(s.key.clone(), v.clone());
            }
        }
        out
    }
}

fn invalid(message: impl Into<String>) -> IpcError {
    fail("manifest_invalid", message)
}

fn fail(code: impl Into<String>, message: impl Into<String>) -> IpcError {
    IpcError {
        code: code.into(),
        message: message.into(),
        details: None,
    }
}
