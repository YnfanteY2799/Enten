//! Install from a file (Sources page §4a, M03 task 12, `enten-package.md` §5). Tier 1 only.
//!
//! One reader for every file the page takes: a bare manifest `.json`, a `.enten` zip, an `enten-sources.json` list
//! (F88) and a repository index. It is sniffed by content, not by name. Reading never installs and never touches the
//! network. A `.enten` with `source.wasm`, or any `wasm` manifest, is shown and refused until Milestone 17.
//!
//! A signed `.enten` pins its author key on the first install (`sources.signer_fp`, migration 0013, TOFU). A copy signed
//! by another key, or an unsigned copy of a pinned source, is refused (`package_key_changed`): a different key is a new
//! extension, not an update. Removing the source forgets the pin.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::io::Read as _;
use std::path::Path;

use ed25519_dalek::Verifier;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::SourceEngine;
use super::manifest::parse_manifest;
use super::persist::{self, sha256_hex};
use super::repo::{self, RepoIndex};
use super::share;
use super::types::Source;
use crate::db::Db;
use crate::error::IpcError;

/// A package unpacks to at most this (`enten-package.md` §3), and no file read here is bigger.
const MAX_BYTES: u64 = 20 << 20;
/// Everything a `.enten` may hold. The names are flat, so no entry can point outside the package.
const PACKAGE_FILES: [&str; 6] = [
    "manifest.json",
    "source.wasm",
    "icon.png",
    "README.md",
    "LICENSE",
    "SIGNATURE",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InstallKind {
    Package,
    Manifest,
    List,
    Index,
}

/// One source in the file (`sources_read_file`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallEntry {
    pub id: String,
    pub name: String,
    pub mode: String,
    pub lang: String,
    #[serde(rename = "type")]
    pub type_: String,
    /// 1 reads a feed or a page; 2 runs sandboxed code.
    pub tier: u8,
    /// Every host it may reach (a list row: its feed's host).
    pub hosts: Vec<String>,
    pub nsfw: bool,
    pub version: Option<String>,
    /// Installed already: installing it again updates it.
    pub installed: bool,
    pub installed_version: Option<String>,
    /// Why it cannot be installed from this file: `wasm` (needs a later Enten), `needs_repo` (a list row that comes
    /// from a repository), `missing` (its manifest is not next to the index), `dropped` (the index came without its folder),
    /// `key_changed` (installed signed by another key), `unsigned_now` (installed signed; this copy is not).
    pub blocked: Option<String>,
}

/// What a file holds, before anything is installed (`sources_read_file`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPreview {
    pub kind: InstallKind,
    /// A repository's or a list's own name, when it has one.
    pub name: Option<String>,
    pub signed: bool,
    /// The signing key's fingerprint, `xxxx xxxx xxxx xxxx`.
    pub signer: Option<String>,
    pub entries: Vec<InstallEntry>,
    /// `unsigned` (installing needs `acceptUnsigned`), `wasm`, `dropped_index`.
    pub warnings: Vec<String>,
}

/// Who signed a package: the whole key as hex (what is pinned) and its first 16 digits, grouped (what the sheet shows).
#[derive(Debug, Clone, PartialEq, Eq)]
struct Signer {
    fp: String,
    shown: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PackageSignature {
    alg: String,
    public_key: String,
    files: BTreeMap<String, String>,
    signature: String,
}

enum FileRead {
    Manifest {
        text: String,
        value: Value,
    },
    Package {
        text: String,
        value: Value,
        signer: Option<Signer>,
        wasm: bool,
    },
    List(String),
    Index {
        index: RepoIndex,
        text: String,
    },
}

/// Reads a file and says what installing it would do. Installs nothing.
pub async fn read_file(db: &Db, path: &str) -> Result<InstallPreview, IpcError> {
    let path = Path::new(path);
    let installed = installed_versions(db).await?;
    let preview = match sniff(path)? {
        FileRead::Manifest { text, value } => {
            let mut entry = manifest_entry(&value, &installed);
            if entry.blocked.is_none() {
                parse_manifest(&text).map_err(not_ours_because)?;
                refuse_reserved_id(&entry.id)?;
                entry.blocked = pin_refusal(db, &entry.id, None).await?.map(str::to_string);
            }
            shape(InstallKind::Manifest, None, None, vec![entry])
        }
        FileRead::Package {
            text,
            value,
            signer,
            wasm,
        } => {
            let mut entry = manifest_entry(&value, &installed);
            if wasm {
                entry.tier = 2;
                entry.blocked = Some("wasm".into());
            } else {
                parse_manifest(&text).map_err(not_ours_because)?;
                refuse_reserved_id(&entry.id)?;
                entry.blocked = pin_refusal(db, &entry.id, signer.as_ref())
                    .await?
                    .map(str::to_string);
            }
            shape(
                InstallKind::Package,
                None,
                signer.map(|signer| signer.shown),
                vec![entry],
            )
        }
        FileRead::List(text) => {
            let read = share::import_read(db, &text).await?;
            let entries = read
                .data
                .sources
                .iter()
                .map(|source| {
                    let wasm = is_wasm(&source.type_);
                    let feed = source.url.as_deref().filter(|url| {
                        !url.is_empty() && matches!(source.type_.as_str(), "rss" | "torznab")
                    });
                    let here = installed.contains_key(&source.id);
                    InstallEntry {
                        id: source.id.clone(),
                        name: source.name.clone(),
                        mode: source.mode.clone(),
                        lang: source.lang.clone(),
                        type_: source.type_.clone(),
                        tier: if wasm { 2 } else { 1 },
                        hosts: feed.and_then(host_of).into_iter().collect(),
                        nsfw: false,
                        version: source.version.clone(),
                        installed: here,
                        installed_version: installed.get(&source.id).cloned().flatten(),
                        blocked: if here || feed.is_some() {
                            None
                        } else if wasm {
                            Some("wasm".into())
                        } else {
                            Some("needs_repo".into())
                        },
                    }
                })
                .collect();
            // A list carries no code and no signature: it only names feeds and repositories.
            InstallPreview {
                kind: InstallKind::List,
                name: None,
                signed: false,
                signer: None,
                entries,
                warnings: Vec::new(),
            }
        }
        FileRead::Index { index, text } => {
            let (signed, pin) = repo::verify_or_confirm(&index, &text, true)?;
            let dropped = in_dropped_folder(path);
            let folder = path.parent();
            let entries = index
                .plugins
                .iter()
                .map(|plugin| {
                    let wasm = is_wasm(&plugin.type_);
                    let manifest = folder
                        .filter(|_| !dropped && !wasm)
                        .and_then(|folder| repo::manifest_path_in(folder, &plugin.manifest).ok())
                        .and_then(|file| std::fs::read_to_string(file).ok())
                        .and_then(|text| parse_manifest(&text).ok());
                    let hosts = manifest
                        .as_ref()
                        .map(|m| m.permissions.hosts.clone())
                        .unwrap_or_else(|| plugin.hosts.clone());
                    InstallEntry {
                        id: plugin.id.clone(),
                        name: plugin.name.clone(),
                        mode: plugin.mode.clone(),
                        lang: plugin.lang.clone(),
                        type_: if wasm {
                            "wasm".into()
                        } else {
                            plugin.type_.clone()
                        },
                        tier: if wasm { 2 } else { 1 },
                        hosts,
                        nsfw: plugin.nsfw,
                        version: Some(plugin.version.clone()),
                        installed: installed.contains_key(&plugin.id),
                        installed_version: installed.get(&plugin.id).cloned().flatten(),
                        blocked: if wasm {
                            Some("wasm".into())
                        } else if dropped {
                            Some("dropped".into())
                        } else if manifest.is_none() {
                            Some("missing".into())
                        } else {
                            None
                        },
                    }
                })
                .collect();
            let mut preview = shape(
                InstallKind::Index,
                Some(index.name.clone()),
                pin.as_deref().and_then(repo::fingerprint_hex16),
                entries,
            );
            preview.signed = signed;
            if signed {
                preview.warnings.retain(|warning| warning != "unsigned");
            }
            if dropped {
                preview.warnings.push("dropped_index".into());
            }
            preview
        }
    };
    Ok(preview)
}

/// Installs what `pick` names (everything installable for `None`). Reads the file again: the preview is not trusted.
pub async fn install(
    engine: &SourceEngine,
    db: &Db,
    path: &str,
    pick: Option<Vec<String>>,
    accept_unsigned: bool,
) -> Result<Vec<Source>, IpcError> {
    if pick.as_ref().is_some_and(Vec::is_empty) {
        return Err(IpcError::new(
            "package_invalid",
            "Pick at least one source.",
        ));
    }
    let path = Path::new(path);
    match sniff(path)? {
        FileRead::Manifest { text, value } => {
            install_one(
                db,
                &text,
                &value,
                false,
                None,
                accept_unsigned,
                pick.as_deref(),
            )
            .await
        }
        FileRead::Package {
            text,
            value,
            signer,
            wasm,
        } => {
            install_one(
                db,
                &text,
                &value,
                wasm,
                signer.as_ref(),
                accept_unsigned,
                pick.as_deref(),
            )
            .await
        }
        FileRead::List(text) => {
            let read = share::import_read(db, &text).await?;
            let before: HashSet<String> = installed_versions(db).await?.into_keys().collect();
            let pick =
                pick.unwrap_or_else(|| read.data.sources.iter().map(|s| s.id.clone()).collect());
            share::import_apply(engine, db, read.data, &pick, false).await?;
            Ok(persist::list_sources(db, None)
                .await?
                .into_iter()
                .filter(|source| !before.contains(&source.id) || pick.contains(&source.id))
                .collect())
        }
        FileRead::Index { .. } => {
            if in_dropped_folder(path) {
                return Err(IpcError::new(
                    "package_invalid",
                    "Enten got a copy of this index without the folder around it. Pick it with From a file… instead.",
                ));
            }
            let folder = path
                .parent()
                .filter(|p| !p.as_os_str().is_empty())
                .ok_or_else(|| IpcError::new("repo_invalid", "index file has no parent folder"))?;
            let added =
                repo::add_local_folder_picked(db, folder, accept_unsigned, pick.as_deref()).await?;
            Ok(persist::list_sources(db, None)
                .await?
                .into_iter()
                .filter(|source| source.repo_url.as_deref() == Some(added.url.as_str()))
                .filter(|source| pick.as_ref().is_none_or(|pick| pick.contains(&source.id)))
                .collect())
        }
    }
}

async fn install_one(
    db: &Db,
    text: &str,
    value: &Value,
    wasm: bool,
    signer: Option<&Signer>,
    accept_unsigned: bool,
    pick: Option<&[String]>,
) -> Result<Vec<Source>, IpcError> {
    if wasm
        || value
            .get("type")
            .and_then(Value::as_str)
            .is_some_and(is_wasm)
    {
        return Err(IpcError::new(
            "wasm_unsupported_abi",
            "This extension needs a later Enten.",
        ));
    }
    if signer.is_none() && !accept_unsigned {
        return Err(IpcError::new(
            "package_unsigned_needs_confirm",
            "Anyone could have written this file: confirm that you trust where it came from.",
        ));
    }
    let manifest = parse_manifest(text).map_err(not_ours_because)?;
    refuse_reserved_id(&manifest.id)?;
    if pick.is_some_and(|pick| !pick.contains(&manifest.id)) {
        return Ok(Vec::new());
    }
    if let Some(why) = pin_refusal(db, &manifest.id, signer).await? {
        return Err(IpcError::new(
            "package_key_changed",
            if why == "key_changed" {
                "Signed by someone else than before. Remove the installed source first to install this one."
            } else {
                "The installed source was signed; this copy isn’t. Remove it first to install this one."
            },
        ));
    }
    let source = persist::replace_source_manifest(db, &manifest, text, None).await?;
    // TOFU: the first signed install pins its key; an unsigned one leaves nothing pinned.
    persist::set_signer_pin(db, &source.id, signer.map(|signer| signer.fp.as_str())).await?;
    // Read again: whether it is labelled Unsigned depends on the pin just written.
    Ok(vec![persist::get_source(db, &source.id).await?])
}

/// `user.` ids are Enten's own feeds (`feed_id`). A file may not take one: it would replace a feed, and a source with
/// no repository and no signer is labelled Unsigned unless its id says it is a feed the user typed in.
pub(super) fn refuse_reserved_id(id: &str) -> Result<(), IpcError> {
    if id.starts_with("user.") {
        let mut error = not_ours();
        error.details = Some(
            serde_json::json!({ "reason": "ids that start with `user.` are kept for feeds added in Enten" }),
        );
        return Err(error);
    }
    Ok(())
}

/// Why installing over the live source `id` is refused, from its pinned key: `key_changed` (another key signed this
/// copy) or `unsigned_now` (this copy is unsigned). A source not installed, or installed unpinned, takes either.
async fn pin_refusal(
    db: &Db,
    id: &str,
    signer: Option<&Signer>,
) -> Result<Option<&'static str>, IpcError> {
    let Some(Some(pinned)) = persist::signer_pin(db, id).await? else {
        return Ok(None);
    };
    Ok(match signer {
        Some(signer) if signer.fp == pinned => None,
        Some(_) => Some("key_changed"),
        None => Some("unsigned_now"),
    })
}

fn sniff(path: &Path) -> Result<FileRead, IpcError> {
    let meta = std::fs::metadata(path).map_err(io)?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_BYTES {
        return Err(IpcError::new(
            "package_invalid",
            "That file is empty or too big.",
        ));
    }
    let bytes = std::fs::read(path).map_err(io)?;
    if bytes.starts_with(b"PK\x03\x04") {
        return read_package(&bytes);
    }
    let text = String::from_utf8(bytes).map_err(|_| not_ours())?;
    let text = text.trim_start_matches('\u{feff}').to_string();
    let value: Value = serde_json::from_str(&text).map_err(|_| not_ours())?;
    if value.get("format").and_then(Value::as_str) == Some("enten-sources") {
        return Ok(FileRead::List(text));
    }
    if value.get("plugins").is_some_and(Value::is_array) {
        let (index, text) = repo::parse_index_text(&text)?;
        return Ok(FileRead::Index { index, text });
    }
    if value.get("endpoints").is_some() || value.get("type").is_some() {
        return Ok(FileRead::Manifest { text, value });
    }
    Err(not_ours())
}

fn read_package(bytes: &[u8]) -> Result<FileRead, IpcError> {
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(package_invalid)?;
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut total: u64 = 0;
    for i in 0..zip.len() {
        // An encrypted entry fails here: packages are never encrypted.
        let entry = zip.by_index(i).map_err(package_invalid)?;
        let name = entry.name().map_err(package_invalid)?.into_owned();
        if entry.is_dir() || entry.is_symlink() || !PACKAGE_FILES.contains(&name.as_str()) {
            return Err(package_invalid(format!("unexpected entry `{name}`")));
        }
        if files.contains_key(&name) {
            return Err(package_invalid(format!("`{name}` is in it twice")));
        }
        let mut buf = Vec::new();
        entry
            .take(MAX_BYTES - total + 1)
            .read_to_end(&mut buf)
            .map_err(package_invalid)?;
        total += buf.len() as u64;
        if total > MAX_BYTES {
            return Err(package_invalid("it unpacks to more than 20 MB"));
        }
        files.insert(name, buf);
    }
    let manifest = files
        .get("manifest.json")
        .ok_or_else(|| package_invalid("it has no manifest.json"))?;
    let text = String::from_utf8(manifest.clone()).map_err(package_invalid)?;
    let value: Value = serde_json::from_str(&text).map_err(package_invalid)?;
    let wasm = files.contains_key("source.wasm")
        || value
            .get("type")
            .and_then(Value::as_str)
            .is_some_and(is_wasm);
    let signer = match files.get("SIGNATURE") {
        Some(raw) => Some(verify_package(raw, &files)?),
        None => None,
    };
    Ok(FileRead::Package {
        text,
        value,
        signer,
        wasm,
    })
}

/// Checks `SIGNATURE` (`enten-package.md` §3) and returns the signer's fingerprint.
fn verify_package(raw: &[u8], files: &BTreeMap<String, Vec<u8>>) -> Result<Signer, IpcError> {
    let sig: PackageSignature =
        serde_json::from_slice(raw).map_err(|_| bad_signature("SIGNATURE is not valid JSON"))?;
    if sig.alg != "ed25519" {
        return Err(bad_signature("only ed25519 signatures are read"));
    }
    let listed: BTreeSet<&str> = sig.files.keys().map(String::as_str).collect();
    let present: BTreeSet<&str> = files
        .keys()
        .map(String::as_str)
        .filter(|name| *name != "SIGNATURE")
        .collect();
    if listed != present {
        return Err(bad_signature(
            "SIGNATURE lists other files than the package holds",
        ));
    }
    for (name, hash) in &sig.files {
        let bytes = files.get(name).map(Vec::as_slice).unwrap_or_default();
        if !sha256_hex(bytes).eq_ignore_ascii_case(hash) {
            return Err(bad_signature(format!("`{name}` was changed after signing")));
        }
    }
    let body =
        serde_json::json!({ "alg": sig.alg, "publicKey": sig.public_key, "files": sig.files });
    let canonical =
        serde_json_canonicalizer::to_vec(&body).map_err(|e| bad_signature(format!("JCS: {e}")))?;
    let key = repo::parse_ed25519_key(&sig.public_key)?;
    let signature = repo::parse_ed25519_sig(&sig.signature)?;
    key.verify(&canonical, &signature)
        .map_err(|_| bad_signature("the signature does not match"))?;
    let shown = repo::fingerprint_hex16(&sig.public_key)
        .ok_or_else(|| bad_signature("the key is too short"))?;
    // The pin is the whole key: 16 hex digits are for people to compare, not for a pin.
    let fp = hex::encode(key.as_bytes());
    Ok(Signer { fp, shown })
}

fn manifest_entry(value: &Value, installed: &HashMap<String, Option<String>>) -> InstallEntry {
    let text = |key: &str| {
        value
            .get(key)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    let type_ = text("type");
    let wasm = is_wasm(&type_);
    let id = text("id");
    InstallEntry {
        installed: installed.contains_key(&id),
        installed_version: installed.get(&id).cloned().flatten(),
        name: text("name"),
        mode: text("mode"),
        lang: text("lang"),
        type_: if wasm { "wasm".into() } else { type_ },
        tier: if wasm { 2 } else { 1 },
        hosts: value
            .pointer("/permissions/hosts")
            .and_then(Value::as_array)
            .map(|hosts| {
                hosts
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default(),
        nsfw: value.get("nsfw").and_then(Value::as_bool).unwrap_or(false),
        version: value
            .get("version")
            .and_then(Value::as_str)
            .map(str::to_string),
        blocked: wasm.then(|| "wasm".to_string()),
        id,
    }
}

/// A manifest or package: unsigned unless its `SIGNATURE` verified.
fn shape(
    kind: InstallKind,
    name: Option<String>,
    signer: Option<String>,
    entries: Vec<InstallEntry>,
) -> InstallPreview {
    let mut warnings = Vec::new();
    if signer.is_none() {
        warnings.push("unsigned".to_string());
    }
    if entries
        .iter()
        .any(|entry| entry.blocked.as_deref() == Some("wasm"))
    {
        warnings.push("wasm".to_string());
    }
    InstallPreview {
        kind,
        name,
        signed: signer.is_some(),
        signer,
        entries,
        warnings,
    }
}

async fn installed_versions(db: &Db) -> Result<HashMap<String, Option<String>>, IpcError> {
    Ok(persist::list_sources(db, None)
        .await?
        .into_iter()
        .map(|source| (source.id, source.version))
        .collect())
}

/// A dropped file is a copy in Enten's own folder: a repository index there has lost the manifests beside it.
fn in_dropped_folder(path: &Path) -> bool {
    path.parent()
        .and_then(Path::file_name)
        .is_some_and(|name| name == crate::dropped::FOLDER)
}

fn is_wasm(type_: &str) -> bool {
    matches!(type_, "wasm" | "extension")
}

fn host_of(url: &str) -> Option<String> {
    url::Url::parse(url).ok()?.host_str().map(str::to_string)
}

fn not_ours() -> IpcError {
    IpcError::new(
        "package_invalid",
        "This isn’t a source file Enten understands.",
    )
}

fn not_ours_because(cause: IpcError) -> IpcError {
    let mut error = not_ours();
    error.details = Some(serde_json::json!({ "reason": cause.message }));
    error
}

fn package_invalid(cause: impl std::fmt::Display) -> IpcError {
    let mut error = not_ours();
    error.details = Some(serde_json::json!({ "reason": cause.to_string() }));
    error
}

fn bad_signature(reason: impl Into<String>) -> IpcError {
    let mut error = IpcError::new(
        "package_signature",
        "This file’s signature doesn’t match its contents.",
    );
    error.details = Some(serde_json::json!({ "reason": reason.into() }));
    error
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("io", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use std::io::Write as _;

    const MANIFEST: &str =
        include_str!("../../../docs/reference/schema/examples/community.nyaa-si.json");

    fn zip_of(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut out = std::io::Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut out);
            let options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored);
            for (name, bytes) in files {
                zip.start_file(*name, options).unwrap();
                zip.write_all(bytes).unwrap();
            }
            zip.finish().unwrap();
        }
        out.into_inner()
    }

    fn signature_for(key: &SigningKey, files: &[(&str, &[u8])]) -> Vec<u8> {
        use base64::Engine;
        let b64 = base64::engine::general_purpose::STANDARD;
        let public_key = format!("ed25519:{}", b64.encode(key.verifying_key().as_bytes()));
        let hashes: BTreeMap<String, String> = files
            .iter()
            .map(|(name, bytes)| (name.to_string(), sha256_hex(bytes)))
            .collect();
        let body =
            serde_json::json!({ "alg": "ed25519", "publicKey": public_key, "files": hashes });
        let canonical = serde_json_canonicalizer::to_vec(&body).unwrap();
        let signature = format!("ed25519:{}", b64.encode(key.sign(&canonical).to_bytes()));
        serde_json::to_vec(&serde_json::json!({
            "alg": "ed25519", "publicKey": public_key, "files": hashes, "signature": signature
        }))
        .unwrap()
    }

    fn write(dir: &Path, name: &str, bytes: &[u8]) -> String {
        let path = dir.join(name);
        std::fs::write(&path, bytes).unwrap();
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn a_package_is_read_by_content_and_its_signature_checked() {
        let dir = tempfile::tempdir().unwrap();
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let files: [(&str, &[u8]); 1] = [("manifest.json", MANIFEST.as_bytes())];
        let sig = signature_for(&key, &files);
        let signed = zip_of(&[("manifest.json", MANIFEST.as_bytes()), ("SIGNATURE", &sig)]);
        // The name says nothing: the bytes say it is a package.
        let FileRead::Package { signer, wasm, .. } =
            sniff(Path::new(&write(dir.path(), "x.json", &signed))).unwrap()
        else {
            panic!("a zip is a package");
        };
        let signer = signer.expect("a valid SIGNATURE gives its signer");
        assert_eq!((signer.fp.len(), signer.shown.len()), (64, 19));
        assert!(signer.fp.starts_with(&signer.shown.replace(' ', "")));
        assert!(!wasm);

        let tampered_manifest = MANIFEST.replace("Nyaa", "Naya");
        let tampered = zip_of(&[
            ("manifest.json", tampered_manifest.as_bytes()),
            ("SIGNATURE", &sig),
        ]);
        let Err(error) = sniff(Path::new(&write(dir.path(), "t.enten", &tampered))) else {
            panic!("a changed file must not verify");
        };
        assert_eq!(error.code, "package_signature");

        let with_code = zip_of(&[
            ("manifest.json", MANIFEST.as_bytes()),
            ("source.wasm", b"\0asm"),
        ]);
        let FileRead::Package { wasm, signer, .. } =
            sniff(Path::new(&write(dir.path(), "w.enten", &with_code))).unwrap()
        else {
            panic!("a zip is a package");
        };
        assert!(wasm && signer.is_none());

        for bad in [
            zip_of(&[("../manifest.json", MANIFEST.as_bytes())]),
            zip_of(&[("manifest.json", MANIFEST.as_bytes()), ("run.exe", b"MZ")]),
            zip_of(&[("icon.png", b"png")]),
        ] {
            let Err(error) = sniff(Path::new(&write(dir.path(), "b.enten", &bad))) else {
                panic!("a package with a stray, escaping or missing file is refused");
            };
            assert_eq!(error.code, "package_invalid");
        }
        let Err(error) = sniff(Path::new(&write(dir.path(), "n.json", b"{\"hello\":1}"))) else {
            panic!("JSON that is none of the four is refused");
        };
        assert_eq!(error.code, "package_invalid");
    }

    #[tokio::test]
    async fn installing_a_file_needs_the_unsigned_ok_and_refuses_code() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let engine = SourceEngine::new().unwrap();
        let manifest = write(dir.path(), "nyaa.json", MANIFEST.as_bytes());

        let preview = read_file(&db, &manifest).await.unwrap();
        assert_eq!(preview.kind, InstallKind::Manifest);
        assert_eq!(preview.warnings, vec!["unsigned".to_string()]);
        let entry = &preview.entries[0];
        assert_eq!(
            (entry.tier, entry.installed, entry.blocked.as_deref()),
            (1, false, None)
        );
        assert!(!entry.hosts.is_empty());

        let error = install(&engine, &db, &manifest, None, false)
            .await
            .unwrap_err();
        assert_eq!(error.code, "package_unsigned_needs_confirm");
        let installed = install(&engine, &db, &manifest, None, true).await.unwrap();
        assert_eq!(installed.len(), 1);
        assert!(
            installed[0].unsigned,
            "a bare manifest has nobody behind it"
        );
        assert!(read_file(&db, &manifest).await.unwrap().entries[0].installed);

        // A feed typed into Enten has no repository and no signer either, but is not labelled.
        let feed = engine
            .add_feed(
                &db,
                "https://feeds.example.org/rss",
                "rss",
                None,
                crate::settings::Mode::Anime,
                None,
            )
            .await
            .unwrap();
        assert!(feed.id.starts_with("user.") && !feed.unsigned);
        // …and a file cannot pass itself off as one.
        let posing = MANIFEST.replacen("\"id\": \"", "\"id\": \"user.", 1);
        assert!(posing.contains("\"id\": \"user."));
        let posing = write(dir.path(), "posing.json", posing.as_bytes());
        let error = read_file(&db, &posing).await.unwrap_err();
        assert_eq!(error.code, "package_invalid");
        let error = install(&engine, &db, &posing, None, true)
            .await
            .unwrap_err();
        assert_eq!(error.code, "package_invalid");

        let with_code = zip_of(&[
            ("manifest.json", MANIFEST.as_bytes()),
            ("source.wasm", b"\0asm"),
        ]);
        let package = write(dir.path(), "code.enten", &with_code);
        let preview = read_file(&db, &package).await.unwrap();
        assert_eq!(preview.entries[0].blocked.as_deref(), Some("wasm"));
        assert!(preview.warnings.contains(&"wasm".to_string()));
        let error = install(&engine, &db, &package, None, true)
            .await
            .unwrap_err();
        assert_eq!(error.code, "wasm_unsupported_abi");
    }

    #[tokio::test]
    async fn a_signed_package_pins_its_key_and_refuses_another_until_removed() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let engine = SourceEngine::new().unwrap();
        let package = |name: &str, key: Option<&SigningKey>| {
            let files: [(&str, &[u8]); 1] = [("manifest.json", MANIFEST.as_bytes())];
            let bytes = match key {
                Some(key) => {
                    let sig = signature_for(key, &files);
                    zip_of(&[("manifest.json", MANIFEST.as_bytes()), ("SIGNATURE", &sig)])
                }
                None => zip_of(&files),
            };
            write(dir.path(), name, &bytes)
        };
        let alice = SigningKey::from_bytes(&[1u8; 32]);
        let mallory = SigningKey::from_bytes(&[2u8; 32]);
        let by_alice = package("alice.enten", Some(&alice));
        let by_mallory = package("mallory.enten", Some(&mallory));
        let unsigned = package("plain.enten", None);

        let first = install(&engine, &db, &by_alice, None, false).await.unwrap();
        let id = first[0].id.clone();
        assert!(!first[0].unsigned, "a pinned signer is not Unsigned");
        let pin = persist::signer_pin(&db, &id).await.unwrap().flatten();
        assert_eq!(
            pin.as_deref(),
            Some(hex::encode(alice.verifying_key().as_bytes()).as_str())
        );
        // The same author again is an update.
        install(&engine, &db, &by_alice, None, false).await.unwrap();

        let preview = read_file(&db, &by_mallory).await.unwrap();
        assert_eq!(preview.entries[0].blocked.as_deref(), Some("key_changed"));
        let error = install(&engine, &db, &by_mallory, None, false)
            .await
            .unwrap_err();
        assert_eq!(error.code, "package_key_changed");
        let preview = read_file(&db, &unsigned).await.unwrap();
        assert_eq!(preview.entries[0].blocked.as_deref(), Some("unsigned_now"));
        let error = install(&engine, &db, &unsigned, None, true)
            .await
            .unwrap_err();
        assert_eq!(error.code, "package_key_changed");

        // Removed, it is a new extension: the next key is pinned instead.
        persist::remove_source(&db, &id).await.unwrap();
        assert_eq!(
            read_file(&db, &by_mallory).await.unwrap().entries[0].blocked,
            None
        );
        install(&engine, &db, &by_mallory, None, false)
            .await
            .unwrap();
        let pin = persist::signer_pin(&db, &id).await.unwrap().flatten();
        assert_eq!(
            pin.as_deref(),
            Some(hex::encode(mallory.verifying_key().as_bytes()).as_str())
        );
    }
}
