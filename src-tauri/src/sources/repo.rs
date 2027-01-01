use std::path::{Component, Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::http::{SourceHttp, host_key};
use super::manifest::Manifest;
use super::persist::{self, sha256_hex};
use super::types::{
    Repo, RepoPinned, RepoPreview, RepoPreviewLang, RepoPreviewModes, RepoProblemKind,
};
use crate::db::Db;
use crate::error::IpcError;
use std::collections::{BTreeMap, BTreeSet};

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
    /// Optional on Tier-1 rows; required for wasm in the schema.
    #[serde(default)]
    pub hosts: Vec<String>,
}

pub fn load_index_file(path: &Path) -> Result<(RepoIndex, String), IpcError> {
    let text = std::fs::read_to_string(path).map_err(io)?;
    Ok((parse_index_text(&text)?, text))
}

pub fn parse_index_text(text: &str) -> Result<RepoIndex, IpcError> {
    let index: RepoIndex =
        serde_json::from_str(text).map_err(|e| IpcError::new("repo_invalid", e.to_string()))?;
    if index.schema != 1 {
        return Err(IpcError::new(
            "repo_invalid",
            "unsupported repo index schema",
        ));
    }
    Ok(index)
}

/// First-add TOFU: verify with keys in the document, then pin the key that verified.
/// Returns `(signed, pinned_public_key)`.
pub fn verify_or_confirm(
    index: &RepoIndex,
    raw_json: &str,
    confirm_unsigned: bool,
) -> Result<(bool, Option<String>), IpcError> {
    match &index.signature {
        Some(sig) => {
            let keys = [
                index.public_key.as_deref(),
                index.next_public_key.as_deref(),
            ]
            .into_iter()
            .flatten();
            let mut last_err: Option<IpcError> = None;
            for pk in keys {
                match verify_index_signature(raw_json, pk, sig) {
                    Ok(()) => return Ok((true, Some(pk.to_string()))),
                    Err(e) => last_err = Some(e),
                }
            }
            Err(last_err.unwrap_or_else(|| {
                IpcError::new("repo_signature", "ed25519 signature verification failed")
            }))
        }
        None => {
            if !confirm_unsigned {
                return Err(IpcError::new(
                    "unsigned_repo",
                    "this repository is unsigned; pass confirmUnsigned to continue",
                ));
            }
            Ok((false, None))
        }
    }
}

/// Refresh path: verify only against the stored pin (and previously announced `nextPublicKey`).
/// Never trusts `publicKey` from the fetched body for verification. Blocks signed→unsigned downgrade.
/// Returns `(signed, pinned_public_key_to_store)`.
pub fn verify_refresh(
    index: &RepoIndex,
    raw_json: &str,
    pinned_key: Option<&str>,
    was_signed: bool,
    announced_next: Option<&str>,
) -> Result<(bool, Option<String>), IpcError> {
    if !was_signed {
        // Already accepted as unsigned — allow staying unsigned, or TOFU-upgrade if a sig appears.
        return verify_or_confirm(index, raw_json, true);
    }

    let pin = pinned_key.ok_or_else(|| {
        IpcError::new(
            "repo_signature",
            "signed repo is missing a pinned public key",
        )
    })?;
    let sig = index.signature.as_deref().ok_or_else(|| {
        IpcError::new(
            "repo_downgrade",
            "signed repository cannot refresh as unsigned",
        )
    })?;

    if verify_index_signature(raw_json, pin, sig).is_ok() {
        return Ok((true, Some(pin.to_string())));
    }
    if let Some(next) = announced_next
        && verify_index_signature(raw_json, next, sig).is_ok()
    {
        // Rotation: previous index announced nextPublicKey; new index verifies with it.
        return Ok((true, Some(next.to_string())));
    }
    Err(IpcError::new(
        "repo_signature",
        "index signature does not match the pinned public key (or announced nextPublicKey)",
    ))
}

pub fn verify_index_signature(
    raw_json: &str,
    public_key: &str,
    signature: &str,
) -> Result<(), IpcError> {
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

pub(super) fn parse_ed25519_key(s: &str) -> Result<VerifyingKey, IpcError> {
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

pub(super) fn parse_ed25519_sig(s: &str) -> Result<Signature, IpcError> {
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
    add_local_folder_picked(db, path, confirm_unsigned, None).await
}

/// [`add_local_folder`], installing only the plugins in `pick` (all of them for `None`). Install from a file (§4a).
pub async fn add_local_folder_picked(
    db: &Db,
    path: &Path,
    confirm_unsigned: bool,
    pick: Option<&[String]>,
) -> Result<Repo, IpcError> {
    match index_path_in(path) {
        Ok(index_path) => {
            let (mut index, text) = load_index_file(&index_path)?;
            let (signed, pin) = verify_or_confirm(&index, &text, confirm_unsigned)?;
            let url = path_url(path);
            let repo =
                persist::upsert_repo(db, &url, &index.name, pin.as_deref(), signed, &text).await?;
            if let Some(pick) = pick {
                index.plugins.retain(|plugin| pick.contains(&plugin.id));
            }
            // ponytail: Add Source → Local Folder is "Install"; land every Tier-1 plugin in Installed.
            // Local sha256 is relaxed so a plugin you're writing does not need a rebuilt index.
            install_all_from_local(db, path, &index, false).await?;
            Ok(repo)
        }
        Err(_) => import_loose_folder(db, path).await,
    }
}

/// Fetch a remote `index.min.json` / `index.json` URL (not `index.pb` — protobuf lands later).
pub async fn add_remote_url(
    http: &SourceHttp,
    db: &Db,
    url: &str,
    confirm_unsigned: bool,
) -> Result<Repo, IpcError> {
    let (fetch_url, host) = resolve_remote_fetch(url)?;
    let body = http.get(&fetch_url, &[host], 1.0, 8000, 0).await?;
    let text = index_text(&body)?;
    let index = parse_index_text(text)?;
    let (signed, pin) = verify_or_confirm(&index, text, confirm_unsigned)?;
    persist::upsert_repo(db, &fetch_url, &index.name, pin.as_deref(), signed, text).await
}

/// Read-only Look-before-you-trust preview (F85). Does not write the DB.
pub async fn preview_remote_url(
    http: &SourceHttp,
    db: &Db,
    url: &str,
) -> Result<RepoPreview, IpcError> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err(IpcError::new(
            "bad_url",
            "That doesn’t look like an address.",
        ));
    }
    let (fetch_url, host) = resolve_remote_fetch(trimmed).map_err(|e| {
        if e.code == "bad_url" {
            IpcError::new("bad_url", "That doesn’t look like an address.")
        } else {
            e
        }
    })?;
    let body = http
        .get(&fetch_url, std::slice::from_ref(&host), 1.0, 8000, 0)
        .await
        .map_err(|_| {
            IpcError::new(
                "repo_fetch",
                format!("`{host}` did not return a source index (Enten looks for index.min.json)."),
            )
        })?;
    if body.len() > 2 * 1024 * 1024 {
        return Err(IpcError::new(
            "repo_invalid",
            "The index is too large (over 2 MB).",
        ));
    }
    let raw = index_text(&body)?;
    let index = parse_index_text(raw).map_err(|e| {
        IpcError::new(
            "repo_invalid",
            format!("The index is not valid ({})", e.message),
        )
    })?;

    let fingerprint = index.public_key.as_deref().and_then(fingerprint_hex16);
    let signed = match (&index.signature, index.public_key.as_deref()) {
        (Some(sig), Some(pk)) => verify_index_signature(raw, pk, sig).is_ok(),
        (Some(_), None) => false,
        (None, _) => false,
    };

    let pin = match persist::get_repo_pin(db, &fetch_url).await {
        Ok(pin) => Some(pin),
        Err(_) => persist::get_repo_pin(db, trimmed).await.ok(),
    };
    let already_added = pin.is_some();

    let mut by_mode = RepoPreviewModes {
        anime: 0,
        manga: 0,
        both: 0,
    };
    let mut lang_map: BTreeMap<String, u32> = BTreeMap::new();
    let mut hosts: BTreeSet<String> = BTreeSet::new();
    let mut nsfw_count = 0u32;
    let mut wasm_count = 0u32;
    for plugin in &index.plugins {
        match plugin.mode.as_str() {
            "manga" => by_mode.manga += 1,
            "both" => by_mode.both += 1,
            _ => by_mode.anime += 1,
        }
        *lang_map.entry(plugin.lang.clone()).or_insert(0) += 1;
        if plugin.nsfw {
            nsfw_count += 1;
        }
        if plugin.type_ == "wasm" || plugin.type_ == "extension" {
            wasm_count += 1;
        }
        for h in &plugin.hosts {
            if !h.is_empty() {
                hosts.insert(h.clone());
            }
        }
    }

    let sample_names: Vec<String> = index
        .plugins
        .iter()
        .take(8)
        .map(|p| p.name.clone())
        .collect();
    let by_lang: Vec<RepoPreviewLang> = lang_map
        .into_iter()
        .map(|(lang, count)| RepoPreviewLang { lang, count })
        .collect();

    Ok(RepoPreview {
        name: index.name,
        host,
        url: fetch_url,
        signed,
        fingerprint,
        public_key: index.public_key.clone(),
        signature_broken: index.signature.is_some() && !signed,
        already_added,
        pinned: pin.map(|pin| RepoPinned {
            signed: pin.signed,
            fingerprint: pin.public_key.as_deref().and_then(fingerprint_hex16),
        }),
        by_mode,
        by_lang,
        nsfw_count,
        hosts: hosts.into_iter().collect(),
        wasm_count,
        sample_names,
        plugin_count: index.plugins.len() as u32,
    })
}

/// First 16 hex digits of the ed25519 public key, grouped `xxxx xxxx xxxx xxxx`.
pub(super) fn fingerprint_hex16(public_key: &str) -> Option<String> {
    let b64 = public_key.strip_prefix("ed25519:")?;
    let bytes = B64.decode(b64.trim()).ok()?;
    if bytes.len() < 8 {
        return None;
    }
    Some(group_hex16(&hex::encode(&bytes[..8])))
}

/// 16 hex digits as `xxxx xxxx xxxx xxxx`.
pub(super) fn group_hex16(hex: &str) -> String {
    format!(
        "{} {} {} {}",
        &hex[..4],
        &hex[4..8],
        &hex[8..12],
        &hex[12..16]
    )
}

/// Re-fetch a known remote repo; verifies against the stored TOFU pin (no unsigned downgrade). A failure is noted on
/// the repository (migration 0014) before it is returned, so its row can say why its updates wait.
pub async fn refresh_remote_url(http: &SourceHttp, db: &Db, url: &str) -> Result<Repo, IpcError> {
    let pin_row = persist::get_repo_pin(db, url).await?;
    let announced_next = announced_next_key(&pin_row);

    let (fetch_url, host) = resolve_remote_fetch(url)?;
    let fetched = async {
        let body = http.get(&fetch_url, &[host], 1.0, 8000, 0).await?;
        let text = index_text(&body)?.to_string();
        let index = parse_index_text(&text)?;
        Ok::<_, IpcError>((text, index))
    }
    .await;
    let (text, index) = match fetched {
        Ok(fetched) => fetched,
        Err(e) => return Err(noted(db, url, RepoProblemKind::Failing, None, e).await),
    };
    store_refreshed(
        db,
        url,
        &fetch_url,
        &pin_row,
        announced_next.as_deref(),
        &index,
        &text,
    )
    .await
}

/// Reads a local folder's index again, checked against its pinned key like a remote refresh, so what the
/// app lists from it (Available, updates) follows the folder. Adding the folder was the only read before.
pub async fn refresh_local_folder(db: &Db, url: &str) -> Result<Repo, IpcError> {
    let pin_row = persist::get_repo_pin(db, url).await?;
    let announced_next = announced_next_key(&pin_row);
    let read = index_path_in(Path::new(url)).and_then(|path| load_index_file(&path));
    let (index, text) = match read {
        Ok(read) => read,
        Err(e) => return Err(noted(db, url, RepoProblemKind::Failing, None, e).await),
    };
    store_refreshed(
        db,
        url,
        url,
        &pin_row,
        announced_next.as_deref(),
        &index,
        &text,
    )
    .await
}

/// The `nextPublicKey` the stored index announced, which a refreshed index may be signed with instead.
fn announced_next_key(pin_row: &persist::RepoPin) -> Option<String> {
    pin_row
        .index_json
        .as_deref()
        .and_then(|j| serde_json::from_str::<RepoIndex>(j).ok())
        .and_then(|prev| prev.next_public_key)
}

/// Stores a refreshed index at `store_url` if `verify_refresh` accepts it; otherwise notes on `url` why not.
async fn store_refreshed(
    db: &Db,
    url: &str,
    store_url: &str,
    pin_row: &persist::RepoPin,
    announced_next: Option<&str>,
    index: &RepoIndex,
    text: &str,
) -> Result<Repo, IpcError> {
    let pinned = pin_row.public_key.as_deref();
    match verify_refresh(index, text, pinned, pin_row.signed, announced_next) {
        Ok((signed, pin)) => {
            persist::upsert_repo(db, store_url, &index.name, pin.as_deref(), signed, text).await
        }
        Err(e) => {
            let (kind, offered) = refused(index, text, pinned, &e);
            Err(noted(db, url, kind, offered, e).await)
        }
    }
}

/// Whether `listed` is a later version than `installed` (none installed: yes). Dot-separated numbers are
/// compared in turn, a missing one as 0 (1.0.10 after 1.0.9, 1.1 after 1.0.9, 1.0 the same as 1.0.0); a
/// `-` or `+` suffix is ignored. A version that is not numbers counts as later whenever it differs.
pub fn is_newer(listed: &str, installed: Option<&str>) -> bool {
    let Some(installed) = installed else {
        return true;
    };
    let numbers = |version: &str| -> Option<Vec<u64>> {
        let core = version.trim().trim_start_matches(['v', 'V']);
        let core = core.split(['-', '+']).next()?;
        core.split('.').map(|part| part.parse().ok()).collect()
    };
    match (numbers(listed), numbers(installed)) {
        (Some(a), Some(b)) => {
            let len = a.len().max(b.len());
            let at = |v: &[u64], i: usize| v.get(i).copied().unwrap_or(0);
            (0..len)
                .map(|i| at(&a, i).cmp(&at(&b, i)))
                .find(|order| order.is_ne())
                .is_some_and(|order| order.is_gt())
        }
        _ => listed.trim() != installed.trim(),
    }
}

/// Why `verify_refresh` refused an index: a new key that signs its own index can be offered to the user; a signature
/// that matches no key cannot.
fn refused(
    index: &RepoIndex,
    text: &str,
    pinned: Option<&str>,
    error: &IpcError,
) -> (RepoProblemKind, Option<String>) {
    if error.code == "repo_downgrade" {
        return (RepoProblemKind::UnsignedNow, None);
    }
    match (index.signature.as_deref(), index.public_key.as_deref()) {
        (Some(sig), Some(offered))
            if Some(offered) != pinned && verify_index_signature(text, offered, sig).is_ok() =>
        {
            (RepoProblemKind::KeyChanged, Some(offered.to_string()))
        }
        _ => (RepoProblemKind::BadSignature, None),
    }
}

/// Notes the failure on the repository and hands the error back. Noting it may fail too; the error still goes back.
async fn noted(
    db: &Db,
    url: &str,
    kind: RepoProblemKind,
    offered: Option<String>,
    error: IpcError,
) -> IpcError {
    if let Err(e) =
        persist::record_repo_problem(db, url, kind, &error.message, offered.as_deref()).await
    {
        tracing::warn!(error = %e.message, "noting a repository's failed refresh failed");
    }
    error
}

/// F85 *Trust the new key*: fetches the index again and pins `public_key` only if it is the key the index names and
/// signs it with; `None` accepts an index that is no longer signed. Anything else (the key changed again, or the index
/// is signed again) is refused, so the user only ever trusts what the preview showed.
pub async fn trust_key(
    http: &SourceHttp,
    db: &Db,
    url: &str,
    public_key: Option<&str>,
) -> Result<Repo, IpcError> {
    persist::get_repo_pin(db, url).await?;
    let (fetch_url, host) = resolve_remote_fetch(url)?;
    let body = http.get(&fetch_url, &[host], 1.0, 8000, 0).await?;
    let text = index_text(&body)?;
    let index = parse_index_text(text)?;
    let look_again = || {
        IpcError::new(
            "repo_key_moved",
            "The repository changed again since you looked. Look inside it again.",
        )
    };
    match (public_key, index.signature.as_deref()) {
        (Some(key), Some(sig)) => {
            if index.public_key.as_deref() != Some(key) {
                return Err(look_again());
            }
            verify_index_signature(text, key, sig)?;
            persist::upsert_repo(db, &fetch_url, &index.name, Some(key), true, text).await
        }
        (None, None) => persist::upsert_repo(db, &fetch_url, &index.name, None, false, text).await,
        _ => Err(look_again()),
    }
}

/// The text of an index that came over the network.
fn index_text(body: &[u8]) -> Result<&str, IpcError> {
    std::str::from_utf8(body).map_err(|e| IpcError::new("repo_invalid", e.to_string()))
}

fn resolve_remote_fetch(url: &str) -> Result<(String, String), IpcError> {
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
    let parsed =
        url::Url::parse(&fetch_url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
    Ok((fetch_url, host_key(&parsed)))
}

pub async fn install_plugin_from_local(
    db: &Db,
    repo_path: &Path,
    plugin_id: &str,
) -> Result<(), IpcError> {
    let (manifest, json) = read_local_plugin(repo_path, plugin_id)?;
    let url = path_url(repo_path);
    persist::replace_source_manifest(db, &manifest, &json, Some(&url)).await?;
    // The folder was read again for this, so the stored index follows it; a failure is noted on the repository.
    let _ = refresh_local_folder(db, &url).await;
    Ok(())
}

/// F85 *Update all* of one source installed from a local folder; the same rule as
/// [`update_from_remote`].
pub async fn update_from_local(
    db: &Db,
    repo_path: &Path,
    plugin_id: &str,
) -> Result<bool, IpcError> {
    let installed = persist::load_manifest(db, plugin_id).await?;
    let (manifest, json) = read_local_plugin(repo_path, plugin_id)?;
    if !reaches_no_further(&installed, &manifest) {
        return Ok(false);
    }
    persist::replace_source_manifest(db, &manifest, &json, Some(&path_url(repo_path))).await?;
    Ok(true)
}

fn plugin_not_found(plugin_id: &str) -> IpcError {
    IpcError::new("not_found", format!("plugin `{plugin_id}` not in index"))
}

/// A plugin's manifest as the folder holds it now (its index is read again, not the stored one).
fn read_local_plugin(repo_path: &Path, plugin_id: &str) -> Result<(Manifest, String), IpcError> {
    let index_path = index_path_in(repo_path)?;
    let (index, _) = load_index_file(&index_path)?;
    let plugin = index
        .plugins
        .iter()
        .find(|p| p.id == plugin_id)
        .ok_or_else(|| plugin_not_found(plugin_id))?;
    let manifest_path = manifest_path_in(repo_path, &plugin.manifest)?;
    let bytes = std::fs::read(&manifest_path).map_err(io)?;
    // ponytail: local folders are for writing plugins — skip stale index sha256.
    read_plugin_bytes(plugin, &bytes, false)
}

pub async fn install_plugin_from_remote(
    http: &SourceHttp,
    db: &Db,
    repo_url: &str,
    plugin_id: &str,
) -> Result<(), IpcError> {
    let (manifest, json) = fetch_remote_plugin(http, db, repo_url, plugin_id).await?;
    persist::replace_source_manifest(db, &manifest, &json, Some(repo_url)).await?;
    Ok(())
}

/// F85 auto-update of one installed source from its repository's stored index.
/// Returns `false`, and changes nothing, when the new version may reach a host the installed one
/// could not or runs another way (feed, Torznab, WASM): that update waits for the user in Available.
pub async fn update_from_remote(
    http: &SourceHttp,
    db: &Db,
    repo_url: &str,
    plugin_id: &str,
) -> Result<bool, IpcError> {
    let installed = persist::load_manifest(db, plugin_id).await?;
    let (manifest, json) = fetch_remote_plugin(http, db, repo_url, plugin_id).await?;
    if !reaches_no_further(&installed, &manifest) {
        return Ok(false);
    }
    persist::replace_source_manifest(db, &manifest, &json, Some(repo_url)).await?;
    Ok(true)
}

/// Whether `next` may replace `installed` without the user looking: what they agreed to when they installed it stays
/// as it was. The same id, way of running and mode, no host the installed version could not reach, and nothing for
/// adults when the installed one has none. The rest, like paths and selectors, is what an update is for.
fn reaches_no_further(installed: &Manifest, next: &Manifest) -> bool {
    let known = installed.allow_hosts();
    let new_host = next.allow_hosts().iter().any(|host| !known.contains(host));
    let turns_adult = next.is_adult() && !installed.is_adult();
    !new_host
        && !turns_adult
        && next.type_ == installed.type_
        && next.id == installed.id
        && next.mode == installed.mode
}

/// A plugin's manifest from a remote repository, checked against the stored index's sha256.
async fn fetch_remote_plugin(
    http: &SourceHttp,
    db: &Db,
    repo_url: &str,
    plugin_id: &str,
) -> Result<(Manifest, String), IpcError> {
    let pin_row = persist::get_repo_pin(db, repo_url).await?;
    let index_json = pin_row.index_json.ok_or_else(|| {
        IpcError::new(
            "repo_invalid",
            format!("repo `{repo_url}` has no stored index"),
        )
    })?;
    let index = parse_index_text(&index_json)?;
    let plugin = index
        .plugins
        .iter()
        .find(|p| p.id == plugin_id)
        .ok_or_else(|| plugin_not_found(plugin_id))?;
    let (_, host) = resolve_remote_fetch(repo_url)?;
    let manifest_url = manifest_url(repo_url, &plugin.manifest)?;
    let bytes = http
        .get(manifest_url.as_str(), &[host], 1.0, 8000, 0)
        .await?;
    read_plugin_bytes(plugin, &bytes, true)
}

pub(super) fn manifest_path_in(repo: &Path, manifest: &str) -> Result<PathBuf, IpcError> {
    reject_manifest_ref(manifest)?;
    let rel = Path::new(manifest);
    if rel.is_absolute()
        || rel
            .components()
            .any(|c| !matches!(c, Component::Normal(_) | Component::CurDir))
    {
        return Err(IpcError::new(
            "repo_invalid",
            "plugin manifest path leaves the repo",
        ));
    }
    Ok(repo.join(rel))
}

fn manifest_url(repo_url: &str, manifest: &str) -> Result<url::Url, IpcError> {
    reject_manifest_ref(manifest)?;
    let mut base =
        url::Url::parse(repo_url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
    let index_file = base
        .path_segments()
        .and_then(|mut segs| segs.next_back())
        .is_some_and(|seg| seg == "index.min.json" || seg == "index.json" || seg == "index.pb");
    if index_file && let Ok(mut segs) = base.path_segments_mut() {
        segs.pop();
        segs.push("");
    }
    let joined = base
        .join(manifest)
        .map_err(|e| IpcError::new("repo_invalid", format!("manifest URL: {e}")))?;
    if joined.scheme() != base.scheme()
        || joined.host() != base.host()
        || joined.port_or_known_default() != base.port_or_known_default()
    {
        return Err(IpcError::new(
            "repo_invalid",
            "plugin manifest URL leaves the repo",
        ));
    }
    Ok(joined)
}

fn reject_manifest_ref(manifest: &str) -> Result<(), IpcError> {
    let bad = manifest.is_empty()
        || manifest.contains("://")
        || manifest.starts_with("//")
        || manifest.starts_with('/')
        || manifest.starts_with('\\')
        || manifest
            .split(['/', '\\'])
            .any(|seg| seg == ".." || seg.contains(':'));
    if bad {
        Err(IpcError::new(
            "repo_invalid",
            "plugin manifest path leaves the repo",
        ))
    } else {
        Ok(())
    }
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

pub(super) fn path_url(path: &Path) -> String {
    path.canonicalize()
        .unwrap_or_else(|_| path.to_path_buf())
        .to_string_lossy()
        .into_owned()
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("io", e.to_string())
}

async fn install_all_from_local(
    db: &Db,
    repo_path: &Path,
    index: &RepoIndex,
    require_checksum: bool,
) -> Result<(), IpcError> {
    if index.plugins.is_empty() {
        return Ok(());
    }
    let url = path_url(repo_path);
    let mut installed = 0usize;
    let mut first_err: Option<IpcError> = None;
    for plugin in &index.plugins {
        let installing = async {
            let manifest_path = manifest_path_in(repo_path, &plugin.manifest)?;
            let bytes = std::fs::read(&manifest_path).map_err(io)?;
            install_plugin_bytes(db, &url, plugin, bytes, require_checksum).await
        };
        match installing.await {
            Ok(()) => installed += 1,
            Err(e) => {
                first_err.get_or_insert(e);
            }
        }
    }
    if installed == 0 {
        return Err(first_err.unwrap_or_else(|| {
            IpcError::new("repo_invalid", "no installable plugins in this folder")
        }));
    }
    Ok(())
}

/// Folder with no `index.min.json`: import every root `*.json` that parses as a source manifest.
async fn import_loose_folder(db: &Db, path: &Path) -> Result<Repo, IpcError> {
    let url = path_url(path);
    let mut installed = 0usize;
    let mut first_err: Option<IpcError> = None;
    let entries = std::fs::read_dir(path).map_err(io)?;
    for entry in entries {
        let entry = entry.map_err(io)?;
        let file = entry.path();
        if !file.is_file() {
            continue;
        }
        let name = file
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !name.ends_with(".json") || name == "index.json" || name == "index.min.json" {
            continue;
        }
        let importing = async {
            let text = std::fs::read_to_string(&file).map_err(io)?;
            let manifest = super::manifest::parse_manifest(&text)?;
            persist::replace_source_manifest(db, &manifest, &text, Some(&url)).await
        };
        match importing.await {
            Ok(_) => installed += 1,
            Err(e) => {
                first_err.get_or_insert(e);
            }
        }
    }
    if installed == 0 {
        return Err(first_err.unwrap_or_else(|| {
            IpcError::new(
                "repo_invalid",
                "folder has no index.min.json / index.json, and no source manifest JSON",
            )
        }));
    }
    let folder_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Local plugin")
        .to_string();
    let stub = serde_json::json!({
        "schema": 1,
        "name": folder_name,
        "updated": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
        "plugins": []
    })
    .to_string();
    persist::upsert_repo(db, &url, &folder_name, None, false, &stub).await
}

async fn install_plugin_bytes(
    db: &Db,
    repo_url: &str,
    plugin: &RepoPlugin,
    bytes: Vec<u8>,
    require_checksum: bool,
) -> Result<(), IpcError> {
    let (manifest, json) = read_plugin_bytes(plugin, &bytes, require_checksum)?;
    persist::replace_source_manifest(db, &manifest, &json, Some(repo_url)).await?;
    Ok(())
}

/// Checks a plugin's manifest bytes against the index's sha256 and parses them.
fn read_plugin_bytes(
    plugin: &RepoPlugin,
    bytes: &[u8],
    require_checksum: bool,
) -> Result<(Manifest, String), IpcError> {
    if require_checksum {
        let digest = sha256_hex(bytes);
        if digest != plugin.sha256 {
            return Err(IpcError::new(
                "checksum_mismatch",
                format!(
                    "manifest sha256 mismatch for `{}`: expected {}, got {}",
                    plugin.id, plugin.sha256, digest
                ),
            ));
        }
    }
    let json =
        std::str::from_utf8(bytes).map_err(|e| IpcError::new("manifest_invalid", e.to_string()))?;
    let manifest = super::manifest::parse_manifest(json)?;
    Ok((manifest, json.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_update_is_taken_without_asking_only_when_it_asks_for_nothing_more() {
        let json = include_str!("../../../docs/reference/schema/examples/community.nyaa-si.json");
        let installed = super::super::manifest::parse_manifest(json).unwrap();
        let changed = |change: fn(&mut Manifest)| {
            let mut next = installed.clone();
            change(&mut next);
            reaches_no_further(&installed, &next)
        };
        // What an update is for.
        assert!(changed(|next| next.version = "9.9.9".into()));
        assert!(changed(
            |next| next.endpoints.search = Some("/new?q={query}".into())
        ));
        // What the user agreed to when they installed it.
        assert!(!installed.is_adult());
        assert!(!changed(|next| next.nsfw = true));
        assert!(!changed(|next| next.content_warning = Some("adult".into())));
        assert!(!changed(|next| next
            .permissions
            .hosts
            .push("other.example".into())));
        assert!(!changed(|next| next.id = "other.source".into()));
        assert!(!changed(|next| {
            next.mode = match next.mode {
                crate::sources::SourceMode::Anime => crate::sources::SourceMode::Manga,
                _ => crate::sources::SourceMode::Anime,
            }
        }));
    }

    #[test]
    fn a_later_version_is_later_by_its_numbers() {
        let newer = |listed: &str, installed: &str| is_newer(listed, Some(installed));
        assert!(newer("1.0.10", "1.0.9"));
        assert!(newer("1.1", "1.0.9"));
        assert!(newer("2.0.0", "v1.9.9"));
        assert!(!newer("1.0.0", "1.0.1"));
        assert!(!newer("1.0", "1.0.0"));
        assert!(!newer("1.0.1-beta", "1.0.1"));
        assert!(newer("next", "1.0.0"));
        assert!(!newer("next", "next"));
        assert!(is_newer("1.0.0", None));
    }
    use ed25519_dalek::{Signer, SigningKey};

    fn sign_index(signing: &SigningKey, mut index: Value) -> String {
        let canonical = serde_json_canonicalizer::to_vec(&index).unwrap();
        let sig = signing.sign(&canonical);
        let sig_s = format!("ed25519:{}", B64.encode(sig.to_bytes()));
        index
            .as_object_mut()
            .unwrap()
            .insert("signature".into(), Value::String(sig_s));
        index.to_string()
    }

    #[test]
    fn signed_index_verifies() {
        let signing = SigningKey::from_bytes(&[7u8; 32]);
        let pk = format!("ed25519:{}", B64.encode(signing.verifying_key().as_bytes()));
        let index = serde_json::json!({
            "schema": 1,
            "name": "Signed",
            "updated": "2026-12-04T00:00:00Z",
            "publicKey": pk,
            "plugins": []
        });
        let text = sign_index(&signing, index);
        let parsed = parse_index_text(&text).unwrap();
        let (signed, pin) = verify_or_confirm(&parsed, &text, false).unwrap();
        assert!(signed);
        assert!(pin.is_some());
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
        let parsed = parse_index_text(&text).unwrap();
        let err = verify_or_confirm(&parsed, &text, false).unwrap_err();
        assert_eq!(err.code, "repo_signature");
    }

    #[test]
    fn refresh_rejects_self_signed_key_swap() {
        let honest = SigningKey::from_bytes(&[7u8; 32]);
        let attacker = SigningKey::from_bytes(&[9u8; 32]);
        let pin = format!("ed25519:{}", B64.encode(honest.verifying_key().as_bytes()));
        let attacker_pk = format!(
            "ed25519:{}",
            B64.encode(attacker.verifying_key().as_bytes())
        );

        let evil = serde_json::json!({
            "schema": 1,
            "name": "Evil",
            "updated": "2026-12-04T00:00:00Z",
            "publicKey": attacker_pk,
            "plugins": []
        });
        let text = sign_index(&attacker, evil);
        let parsed = parse_index_text(&text).unwrap();
        let err = verify_refresh(&parsed, &text, Some(&pin), true, None).unwrap_err();
        assert_eq!(err.code, "repo_signature");
    }

    #[test]
    fn refresh_rejects_unsigned_downgrade() {
        let pin = format!("ed25519:{}", B64.encode([7u8; 32]));
        let text =
            r#"{"schema":1,"name":"Downgrade","updated":"2026-12-04T00:00:00Z","plugins":[]}"#;
        let parsed = parse_index_text(text).unwrap();
        let err = verify_refresh(&parsed, text, Some(&pin), true, None).unwrap_err();
        assert_eq!(err.code, "repo_downgrade");
    }

    #[test]
    fn refresh_rotates_to_announced_next_key() {
        let old = SigningKey::from_bytes(&[7u8; 32]);
        let next = SigningKey::from_bytes(&[8u8; 32]);
        let pin = format!("ed25519:{}", B64.encode(old.verifying_key().as_bytes()));
        let next_pk = format!("ed25519:{}", B64.encode(next.verifying_key().as_bytes()));

        let rotated = serde_json::json!({
            "schema": 1,
            "name": "Rotated",
            "updated": "2026-12-04T00:00:00Z",
            "publicKey": next_pk,
            "plugins": []
        });
        let text = sign_index(&next, rotated);
        let parsed = parse_index_text(&text).unwrap();
        let (signed, stored) =
            verify_refresh(&parsed, &text, Some(&pin), true, Some(&next_pk)).unwrap();
        assert!(signed);
        assert_eq!(stored.as_deref(), Some(next_pk.as_str()));
    }

    #[test]
    fn remote_manifest_stays_on_the_repo_host() {
        let url = manifest_url(
            "https://repo.example/packs/index.min.json",
            "plugins/nyaa.json",
        )
        .unwrap();
        assert_eq!(url.as_str(), "https://repo.example/packs/plugins/nyaa.json");
        assert!(manifest_url("https://repo.example/packs/", "https://evil.test/x").is_err());
        assert!(manifest_url("https://repo.example/packs/", "//evil.test/x").is_err());
        assert!(manifest_url("https://repo.example/packs/", "../secrets").is_err());
    }

    #[test]
    fn local_manifest_stays_inside_the_repo() {
        let repo = Path::new("repo");
        assert_eq!(
            manifest_path_in(repo, "plugins/nyaa.json").unwrap(),
            repo.join("plugins/nyaa.json")
        );
        assert!(manifest_path_in(repo, "../outside.json").is_err());
        assert!(manifest_path_in(repo, "/etc/passwd").is_err());
    }
}
