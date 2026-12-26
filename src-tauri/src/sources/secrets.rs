use serde_json::{Map, Value, json};

use super::manifest::Manifest;
use crate::error::IpcError;
use crate::keychain;

/// `settings_json` stores this object instead of the secret.
/// The password itself lives in the OS keychain under `secretRef`.
const SECRET_REF: &str = "secretRef";

pub fn secret_ref(source_id: &str, key: &str) -> String {
    format!("enten:source:{source_id}:{key}")
}

fn is_secret(manifest: &Manifest, key: &str) -> bool {
    manifest
        .settings
        .iter()
        .any(|setting| setting.key == key && setting.type_ == "secret")
}

fn ref_of(value: &Value) -> Option<&str> {
    value
        .as_object()
        .and_then(|obj| obj.get(SECRET_REF))
        .and_then(Value::as_str)
}

/// True for a value that is, or points to, a secret.
pub fn is_secret_value(manifest: &Manifest, key: &str, value: &Value) -> bool {
    ref_of(value).is_some() || is_secret(manifest, key)
}

/// True when the user (or the manifest) has given a value for `key`.
pub fn is_given(settings: &Value, key: &str) -> bool {
    settings.get(key).is_some_and(|value| {
        ref_of(value).is_some() || value.as_str().is_some_and(|text| !text.is_empty())
    })
}

/// The manifest's secret settings.
pub fn defs(manifest: &Manifest) -> impl Iterator<Item = &super::manifest::SettingDef> {
    manifest
        .settings
        .iter()
        .filter(|setting| setting.type_ == "secret")
}

/// True when a secret key still holds the password in SQLite.
pub fn has_plaintext(manifest: &Manifest, settings: &Value) -> bool {
    let Some(obj) = settings.as_object() else {
        return false;
    };
    obj.iter()
        .any(|(key, value)| is_secret(manifest, key) && value.as_str().is_some())
}

/// Writes each secret setting to the keychain and replaces it with `{ secretRef }`.
pub async fn seal(
    manifest: &Manifest,
    source_id: &str,
    settings: Value,
) -> Result<Value, IpcError> {
    let Some(obj) = settings.as_object() else {
        return Ok(settings);
    };
    let mut out = Map::new();
    for (key, value) in obj {
        if !is_secret(manifest, key) {
            out.insert(key.clone(), value.clone());
            continue;
        }
        let refer = secret_ref(source_id, key);
        match value {
            Value::String(secret) if secret.is_empty() => {
                keychain::delete(&refer).await?;
                out.insert(key.clone(), Value::Null);
            }
            Value::String(secret) => {
                keychain::set(&refer, secret).await?;
                out.insert(key.clone(), json!({ SECRET_REF: refer }));
            }
            Value::Null => {
                keychain::delete(&refer).await?;
                out.insert(key.clone(), Value::Null);
            }
            other => {
                out.insert(key.clone(), other.clone());
            }
        }
    }
    Ok(Value::Object(out))
}

/// Resolves `secretRef` values for an HTTP call. The result must not be stored or returned over IPC.
pub async fn reveal(settings: &Value) -> Result<Value, IpcError> {
    let Some(obj) = settings.as_object() else {
        return Ok(settings.clone());
    };
    let mut out = Map::new();
    for (key, value) in obj {
        if let Some(refer) = ref_of(value) {
            let secret = keychain::get(refer).await?.unwrap_or_default();
            out.insert(key.clone(), Value::String(secret));
        } else {
            out.insert(key.clone(), value.clone());
        }
    }
    Ok(Value::Object(out))
}
