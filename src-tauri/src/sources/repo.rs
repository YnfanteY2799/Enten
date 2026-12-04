use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::http::SourceHttp;
use super::persist::{self, sha256_hex};
use super::types::Repo;
use crate::db::Db;
use crate::error::IpcError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoIndex {
    pub schema: u32,
    pub name: String,
    #[serde(default)]
    pub homepage: Option<String>,
    pub updated: String,
    #[serde(default)]
    pub public_key: Option<String>,
    #[serde(default)]
    pub next_public_key: Option<String>,
    pub plugins: Vec<RepoPlugin>,
    #[serde(default)]
    pub signature: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoPlugin {
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub min_app: Option<String>,
    pub mode: String,
    pub lang: String,
    #[serde(rename = "type")]
    pub type_: String,
    #[serde(default)]
    pub nsfw: bool,
    pub manifest: String,
    pub sha256: String,
    #[serde(default)]
    pub deprecated: Option<String>,
}

pub fn load_index_file(path: &Path) -> Result<(RepoIndex, String), IpcError> {
    let text = std::fs::read_to_string(path).map_err(io)?;
    parse_index_text(&text)
}

pub fn parse_index_text(text: &str) -> Result<(RepoIndex, String), IpcError> {
    let index: RepoIndex =
        serde_json::from_str(text).map_err(|e| IpcError::new("repo_invalid", e.to_string()))?;
    if index.schema != 1 {
        return Err(IpcError::new("repo_invalid", "unsupported repo index schema"));
    }
    Ok((index, text.to_string()))
}

/// Verify signature when present; otherwise require `confirm_unsigned`.
/// Tries `publicKey`, then `nextPublicKey` (rotation).
pub fn verify_or_confirm(index: &RepoIndex, raw_json: &str, confirm_unsigned: bool) -> Result<bool, IpcError> {
    match (&index.public_key, &index.signature) {
        (Some(_), Some(sig)) => {
            let keys = [index.public_key.as_deref(), index.next_public_key.as_deref()]
                .into_iter()
                .flatten();
            let mut last_err: Option<IpcError> = None;
            for pk in keys {
                match verify_index_signature(raw_json, pk, sig) {
                    Ok(()) => return Ok(true),
                    Err(e) => last_err = Some(e),
                }
            }
            Err(last_err.unwrap_or_else(|| {
                IpcError::new("repo_signature", "ed25519 signature verification failed")
            }))
        }
        _ => {
            if !confirm_unsigned {
                return Err(IpcError::new(
                    "unsigned_repo",
                    "this repository is unsigned; pass confirmUnsigned to continue",
                ));
            }
            Ok(false)
        }
    }
}

pub fn verify_index_signature(raw_json: &str, public_key: &str, signature: &str) -> Result<(), IpcError> {
    let vk = parse_ed25519_key(public_key)?;
    let sig = parse_ed25519_sig(signature)?;
    let mut value: Value =
        serde_json::from_str(raw_json).map_err(|e| IpcError::new("repo_invalid", e.to_string()))?;
    if let Some(obj) = value.as_object_mut() {
        obj.remove("signature");
    }
    let canonical = serde_json_canonicalizer::to_vec(&value)
        .map_err(|e| IpcError::new("repo_invalid", format!("JCS: {e}")))?;
    vk.verify(&canonical, &sig)
        .map_err(|_| IpcError::new("repo_signature", "ed25519 signature verification failed"))?;
    Ok(())
}

fn parse_ed25519_key(s: &str) -> Result<VerifyingKey, IpcError> {
    let b64 = s
        .strip_prefix("ed25519:")
        .ok_or_else(|| IpcError::new("repo_invalid", "publicKey must start with ed25519:"))?;
    let bytes = B64
        .decode(b64.trim())
        .map_err(|e| IpcError::new("repo_invalid", format!("publicKey base64: {e}")))?;
    let arr: [u8; 32] = bytes
        .try_into()
        .map_err(|_| IpcError::new("repo_invalid", "publicKey must be 32 bytes"))?;
    VerifyingKey::from_bytes(&arr).map_err(|e| IpcError::new("repo_invalid", e.to_string()))
}

fn parse_ed25519_sig(s: &str) -> Result<Signature, IpcError> {
    let b64 = s
        .strip_prefix("ed25519:")
        .ok_or_else(|| IpcError::new("repo_invalid", "signature must start with ed25519:"))?;
    let bytes = B64
        .decode(b64.trim())
        .map_err(|e| IpcError::new("repo_invalid", format!("signature base64: {e}")))?;
    let arr: [u8; 64] = bytes
        .try_into()
        .map_err(|_| IpcError::new("repo_invalid", "signature must be 64 bytes"))?;
    Ok(Signature::from_bytes(&arr))
}

pub async fn add_local_folder(
    db: &Db,
    path: &Path,
    confirm_unsigned: bool,
) -> Result<Repo, IpcError> {
    let index_path = index_path_in(path)?;
    let (index, text) = load_index_file(&index_path)?;
    let signed = verify_or_confirm(&index, &text, confirm_unsigned)?;
    let url = path_url(path);
    persist::upsert_repo(
        db,
        &url,
        &index.name,
        index.public_key.as_deref(),
        signed,
        &text,
    )
    .await
}

/// Fetch a remote `index.min.json` / `index.json` URL (not `index.pb` — protobuf lands later).
pub async fn add_remote_url(
    http: &SourceHttp,
    db: &Db,
    url: &str,
    confirm_unsigned: bool,
) -> Result<Repo, IpcError> {
    if url.ends_with(".pb") || url.contains("index.pb") {
        return Err(IpcError::new(
            "not_implemented",
            "Keiyoushi index.pb is not loaded yet; use index.min.json or index.json",
        ));
    }
    let fetch_url = if url.ends_with('/') {
        format!("{url}index.min.json")
    } else {
        url.to_string()
    };
    let parsed = url::Url::parse(&fetch_url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
    let host = match parsed.port() {
        Some(p) => format!("{}:{p}", parsed.host_str().unwrap_or("")),
        None => parsed.host_str().unwrap_or("").to_string(),
    };
    let body = http
        .get(&fetch_url, &[host], 1.0, 8000, 0)
        .await?;
    let text = String::from_utf8(body).map_err(|e| IpcError::new("repo_invalid", e.to_string()))?;
    let (index, text) = parse_index_text(&text)?;
    let signed = verify_or_confirm(&index, &text, confirm_unsigned)?;
    persist::upsert_repo(
        db,
        &fetch_url,
        &index.name,
        index.public_key.as_deref(),
        signed,
        &text,
    )
    .await
}

pub async fn install_plugin_from_local(
    db: &Db,
    repo_path: &Path,
    plugin_id: &str,
) -> Result<(), IpcError> {
    let index_path = index_path_in(repo_path)?;
    let (index, _) = load_index_file(&index_path)?;
    let plugin = index
        .plugins
        .iter()
        .find(|p| p.id == plugin_id)
        .ok_or_else(|| IpcError::new("not_found", format!("plugin `{plugin_id}` not in index")))?;
    let manifest_path = repo_path.join(&plugin.manifest);
    let bytes = std::fs::read(&manifest_path).map_err(io)?;
    let digest = sha256_hex(&bytes);
    if digest != plugin.sha256 {
        return Err(IpcError::new(
            "checksum_mismatch",
            format!(
                "manifest sha256 mismatch for `{}`: expected {}, got {}",
                plugin.id, plugin.sha256, digest
            ),
        ));
    }
    let json = String::from_utf8(bytes).map_err(|e| IpcError::new("manifest_invalid", e.to_string()))?;
    let manifest = super::manifest::parse_manifest(&json)?;
    let settings = serde_json::Value::Object(manifest.default_settings());
    let url = path_url(repo_path);
    persist::insert_source(db, &manifest, &json, Some(&url), settings).await?;
    Ok(())
}

fn index_path_in(dir: &Path) -> Result<PathBuf, IpcError> {
    let min = dir.join("index.min.json");
    if min.is_file() {
        return Ok(min);
    }
    let plain = dir.join("index.json");
    if plain.is_file() {
        return Ok(plain);
    }
    Err(IpcError::new(
        "repo_invalid",
        "folder has no index.min.json or index.json",
    ))
}

fn path_url(path: &Path) -> String {
    path.canonicalize()
        .unwrap_or_else(|_| path.to_path_buf())
        .to_string_lossy()
        .into_owned()
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("io", e.to_string())
}


#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    #[test]
    fn signed_index_verifies() {
        // Deterministic key — no OsRng dependency for unit tests.
        let signing = SigningKey::from_bytes(&[7u8; 32]);
        let pk = format!("ed25519:{}", B64.encode(signing.verifying_key().as_bytes()));

        let mut index = serde_json::json!({
            "schema": 1,
            "name": "Signed",
            "updated": "2026-12-04T00:00:00Z",
            "publicKey": pk,
            "plugins": []
        });
        let canonical = serde_json_canonicalizer::to_vec(&index).unwrap();
        let sig = signing.sign(&canonical);
        let sig_s = format!("ed25519:{}", B64.encode(sig.to_bytes()));
        index
            .as_object_mut()
            .unwrap()
            .insert("signature".into(), serde_json::Value::String(sig_s.clone()));
        let text = index.to_string();
        let (parsed, _) = parse_index_text(&text).unwrap();
        assert!(verify_or_confirm(&parsed, &text, false).unwrap());
    }

    #[test]
    fn bad_signature_rejected() {
        let index = serde_json::json!({
            "schema": 1,
            "name": "Bad",
            "updated": "2026-12-04T00:00:00Z",
            "publicKey": format!("ed25519:{}", B64.encode([1u8; 32])),
            "plugins": [],
            "signature": format!("ed25519:{}", B64.encode([2u8; 64]))
        });
        let text = index.to_string();
        let (parsed, _) = parse_index_text(&text).unwrap();
        let err = verify_or_confirm(&parsed, &text, false).unwrap_err();
        assert_eq!(err.code, "repo_signature");
    }
}
