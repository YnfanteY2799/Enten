use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use parking_lot::Mutex;
use tracing::warn;

use super::manifest::parse_manifest;
use super::persist;
use super::repo::{path_url, refresh_local_folder};
use crate::db::Db;
use crate::error::IpcError;

/// Desktop-only local folder/manifest hot reload. Off unless enabled.
pub struct LocalWatch {
    inner: Mutex<Option<WatchState>>,
}

struct WatchState {
    _path: PathBuf,
    _watcher: RecommendedWatcher,
}

impl LocalWatch {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }

    pub fn set(&self, db: Db, path: PathBuf, enabled: bool) -> Result<(), IpcError> {
        let mut guard = self.inner.lock();
        *guard = None;
        if !enabled {
            return Ok(());
        }
        if !path.exists() {
            return Err(IpcError::new(
                "io",
                format!("path does not exist: {}", path.display()),
            ));
        }

        let watch_path = path.clone();
        let db_for_cb = db.clone();
        let last = Arc::new(Mutex::new(HashMap::<PathBuf, u64>::new()));
        let last_cb = Arc::clone(&last);

        let mut watcher =
            notify::recommended_watcher(move |res: Result<notify::Event, notify::Error>| {
                let Ok(event) = res else {
                    return;
                };
                if !matches!(
                    event.kind,
                    EventKind::Modify(_) | EventKind::Create(_) | EventKind::Any
                ) {
                    return;
                }
                for p in event.paths {
                    if p.extension().and_then(|e| e.to_str()) != Some("json") {
                        continue;
                    }
                    let Ok(meta) = std::fs::metadata(&p) else {
                        continue;
                    };
                    let modified = meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_secs())
                        .unwrap_or(0);
                    {
                        let mut map = last_cb.lock();
                        if map.get(&p) == Some(&modified) {
                            continue;
                        }
                        map.insert(p.clone(), modified);
                    }
                    if is_index_file(&p) {
                        // The folder's index changed: what Available and the updates list follow.
                        let Some(folder) = p.parent().map(path_url) else {
                            continue;
                        };
                        let db2 = db_for_cb.clone();
                        tauri::async_runtime::spawn(async move {
                            if let Err(e) = refresh_local_folder(&db2, &folder).await
                                && e.code != "not_found"
                            {
                                warn!(folder = %folder, error = %e.message, "local repository index reload failed");
                            }
                        });
                        continue;
                    }
                    let Ok(text) = std::fs::read_to_string(&p) else {
                        continue;
                    };
                    let Ok(manifest) = parse_manifest(&text) else {
                        continue;
                    };
                    let db2 = db_for_cb.clone();
                    let path_display = p.display().to_string();
                    tauri::async_runtime::spawn(async move {
                        // A source from a local folder stays linked to it. An edited copy of a
                        // remote one does not: it would pass for what that repository signed.
                        let repo = persist::get_source(&db2, &manifest.id)
                            .await
                            .ok()
                            .and_then(|source| source.repo_url)
                            .filter(|url| !url.starts_with("http"));
                        if let Err(e) = persist::replace_source_manifest(
                            &db2,
                            &manifest,
                            &text,
                            repo.as_deref(),
                        )
                        .await
                        {
                            warn!(
                                path = %path_display,
                                error = %e.message,
                                "local source watch reload failed"
                            );
                        }
                    });
                }
            })
            .map_err(|e| IpcError::new("watch", e.to_string()))?;

        let mode = if path.is_dir() {
            RecursiveMode::Recursive
        } else {
            RecursiveMode::NonRecursive
        };
        let watch_target = if path.is_file() {
            path.parent().unwrap_or(Path::new(".")).to_path_buf()
        } else {
            path.clone()
        };
        watcher
            .watch(&watch_target, mode)
            .map_err(|e| IpcError::new("watch", e.to_string()))?;

        *guard = Some(WatchState {
            _path: watch_path,
            _watcher: watcher,
        });
        Ok(())
    }
}

/// `index.min.json` or `index.json`: a repository folder's index, not a source's manifest.
fn is_index_file(path: &Path) -> bool {
    matches!(
        path.file_name().and_then(|name| name.to_str()),
        Some("index.min.json" | "index.json")
    )
}
