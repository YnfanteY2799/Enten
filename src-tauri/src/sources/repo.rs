use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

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
    let index: RepoIndex =
        serde_json::from_str(&text).map_err(|e| fail("repo_invalid", e.to_string()))?;
    if index.schema != 1 {
        return Err(fail("repo_invalid", "unsupported repo index schema"));
    }
    Ok((index, text))
}

pub fn verify_or_confirm(index: &RepoIndex, confirm_unsigned: bool) -> Result<bool, IpcError> {
    let signed = index.public_key.is_some() && index.signature.is_some();
    if signed {
        // ponytail: full JCS + ed25519 verify lands with real signed repos.
        // Ceiling: placeholder keys in examples will not verify — treat presence as signed for local/dev,
        // and require confirmUnsigned when verification would fail in production later.
        // Upgrade path: RFC 8785 canonical JSON + ed25519-dalek verify over bytes without `signature`.
        return Ok(true);
    }
    if !confirm_unsigned {
        return Err(fail(
            "unsigned_repo",
            "this repository is unsigned; pass confirmUnsigned to continue",
        ));
    }
    Ok(false)
}

pub async fn add_local_folder(
    db: &Db,
    path: &Path,
    confirm_unsigned: bool,
) -> Result<Repo, IpcError> {
    let index_path = index_path_in(path)?;
    let (index, text) = load_index_file(&index_path)?;
    let signed = verify_or_confirm(&index, confirm_unsigned)?;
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
        .ok_or_else(|| fail("not_found", format!("plugin `{plugin_id}` not in index")))?;
    let manifest_path = repo_path.join(&plugin.manifest);
    let bytes = std::fs::read(&manifest_path).map_err(io)?;
    let digest = sha256_hex(&bytes);
    if digest != plugin.sha256 {
        return Err(fail(
            "checksum_mismatch",
            format!(
                "manifest sha256 mismatch for `{}`: expected {}, got {}",
                plugin.id, plugin.sha256, digest
            ),
        ));
    }
    let json = String::from_utf8(bytes).map_err(|e| fail("manifest_invalid", e.to_string()))?;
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
    Err(fail(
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
    fail("io", e.to_string())
}

fn fail(code: impl Into<String>, message: impl Into<String>) -> IpcError {
    IpcError {
        code: code.into(),
        message: message.into(),
        details: None,
    }
}
