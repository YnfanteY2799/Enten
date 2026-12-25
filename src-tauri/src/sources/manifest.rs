use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::http::host_key;
use super::types::{SourceMode, SourceType};
use crate::error::IpcError;

const MANIFEST_SCHEMA_JSON: &str =
    include_str!("../../../docs/reference/schema/source-manifest.v1.json");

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
    /// Only `adult` means anything here, see [`Manifest::is_adult`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content_warning: Option<String>,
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

/// Parse + validate a source-manifest.v1 JSON document against the published schema.
pub fn parse_manifest(json: &str) -> Result<Manifest, IpcError> {
    let value: Value =
        serde_json::from_str(json).map_err(|e| invalid(format!("invalid JSON: {e}")))?;
    validate_against_schema(&value)?;
    let manifest: Manifest =
        serde_json::from_value(value).map_err(|e| invalid(format!("manifest shape: {e}")))?;
    if manifest.type_ == SourceType::Wasm {
        return Err(IpcError::new(
            "unsupported_source",
            "WASM sources are not supported yet (Milestone 17)",
        ));
    }
    Ok(manifest)
}

fn manifest_schema() -> &'static Value {
    static SCHEMA: OnceLock<Value> = OnceLock::new();
    SCHEMA.get_or_init(|| {
        serde_json::from_str(MANIFEST_SCHEMA_JSON).expect("source-manifest.v1.json embeds")
    })
}

fn manifest_validator() -> &'static jsonschema::Validator {
    static VALIDATOR: OnceLock<jsonschema::Validator> = OnceLock::new();
    VALIDATOR.get_or_init(|| {
        // Offline: schema `$ref`s are local `#/$defs/…`; do not fetch remote `$schema` meta.
        jsonschema::options()
            .offline()
            .build(manifest_schema())
            .expect("source-manifest.v1 schema compiles")
    })
}

fn validate_against_schema(value: &Value) -> Result<(), IpcError> {
    if let Err(err) = manifest_validator().validate(value) {
        return Err(invalid(err.to_string()));
    }
    Ok(())
}

impl Manifest {
    pub fn is_adult(&self) -> bool {
        self.nsfw || self.content_warning.as_deref() == Some("adult")
    }

    pub fn allow_hosts(&self) -> Vec<String> {
        if !self.permissions.hosts.is_empty() {
            return self.permissions.hosts.clone();
        }
        url::Url::parse(&self.endpoints.base)
            .ok()
            .filter(url::Url::has_host)
            .map(|url| vec![host_key(&url)])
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
    IpcError::new("manifest_invalid", message)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn community_nyaa_passes_schema() {
        let json = include_str!("../../../docs/reference/schema/examples/community.nyaa-si.json");
        parse_manifest(json).expect("community.nyaa-si.json should validate");
    }

    #[test]
    fn bad_id_rejected_by_schema() {
        let err = parse_manifest(
            r#"{
              "schema":1,"id":"bad","name":"Bad","version":"1.0.0","mode":"anime","lang":"en","type":"rss",
              "endpoints":{"base":"https://example.com","search":"https://example.com/?q={query}"},
              "permissions":{"hosts":["example.com"]},
              "capabilities":["search"]
            }"#,
        )
        .unwrap_err();
        assert_eq!(err.code, "manifest_invalid");
    }

    const WASM_MANIFEST_TEMPLATE: &str = r#"{
        "schema": 1,
        "id": "example.lumiere",
        "name": "Lumière",
        "version": "0.6.4",
        "mode": "anime",
        "lang": "fr",
        "type": "__TYPE__",
        "endpoints": { "base": "https://lumiere.example" },
        "permissions": { "hosts": ["lumiere.example"] },
        "wasm": {
            "module": "source.wasm",
            "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
            "abi": "enten:source@1"
        },
        "capabilities": ["search"]
    }"#;

    #[test]
    fn wasm_manifest_refused_as_unsupported() {
        let json = WASM_MANIFEST_TEMPLATE.replace("__TYPE__", "wasm");
        let err = parse_manifest(&json).unwrap_err();
        assert_eq!(err.code, "unsupported_source");
        assert!(err.message.contains("Milestone 17"));
    }

    #[test]
    fn legacy_extension_manifest_refused_as_unsupported() {
        let json = WASM_MANIFEST_TEMPLATE.replace("__TYPE__", "extension");
        let err = parse_manifest(&json).unwrap_err();
        assert_eq!(err.code, "unsupported_source");
        assert!(err.message.contains("Milestone 17"));
    }
}
