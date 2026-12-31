//! What the page can change about the trackers: which one is the main one, the client ID, the ID map, and which entry a series is.

use serde::Serialize;
use serde_json::json;

use super::mal::ClientId;
use super::map::{self, MapStatus};
use super::{Main, Provider, Trackers, ids};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::keychain;
use crate::series::{Unknown, mark_unknown};
use crate::settings::{Mode, SettingsStore};

/// The user's own client ID for MyAnimeList.
const OWN_ID: &str = "enten:tracker:mal:client";
const LONGEST_ID: usize = 128;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProviderStatus {
    pub id: Main,
    pub ready: bool,
    /// `no_client_id`, `refused` or `resting`.
    pub why: Option<&'static str>,
}

/// `TrackersStatus` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackersStatus {
    pub main: Main,
    pub providers: Vec<ProviderStatus>,
    /// Whose client ID MyAnimeList is asked with. Never the ID itself.
    pub mal_client: Option<&'static str>,
    pub map: Option<MapStatus>,
}

fn state(trackers: &Trackers, main: Main) -> ProviderStatus {
    let mal = main == Main::Mal;
    let why = if mal && trackers.mal.client().is_none() {
        Some("no_client_id")
    } else if mal && trackers.mal.is_refused() {
        Some("refused")
    } else if main.provider().is_some_and(|one| trackers.rests(one)) {
        Some("resting")
    } else {
        None
    };
    ProviderStatus {
        id: main,
        ready: why.is_none(),
        why,
    }
}

pub async fn status(db: &Db, trackers: &Trackers) -> Result<TrackersStatus, IpcError> {
    Ok(TrackersStatus {
        main: db.main(),
        providers: Main::ALL.map(|main| state(trackers, main)).to_vec(),
        mal_client: trackers.mal.client().map(|client| match client {
            ClientId::Enten => "enten",
            ClientId::Own => "own",
        }),
        map: map::status(db).await?,
    })
}

/// Before anything else asks: what the settings and the keychain say.
pub async fn begin(db: &Db, trackers: &Trackers, main: Main) {
    db.set_main(main);
    match keychain::get(OWN_ID).await {
        Ok(own) => trackers.mal.use_own(own),
        // It is asked with Enten's then, and Settings says whose it is.
        Err(e) => tracing::warn!(error = %e.message, "the client ID could not be read"),
    }
}

/// `trackers_set_main`. Nothing of any series is changed: each one gets its new facts when it is opened.
pub async fn set_main(
    db: &Db,
    store: &SettingsStore,
    trackers: &Trackers,
    main: Main,
) -> Result<TrackersStatus, IpcError> {
    if state(trackers, main).why == Some("no_client_id") {
        return Err(IpcError::new(
            "tracker_unavailable",
            "there is no client ID for MyAnimeList",
        ));
    }
    store.set(json!({ "trackers": { "main": main } })).await?;
    db.set_main(main);
    status(db, trackers).await
}

/// `trackers_set_client_id`. `None` goes back to Enten's.
pub async fn set_client_id(
    db: &Db,
    trackers: &Trackers,
    id: Option<&str>,
) -> Result<TrackersStatus, IpcError> {
    match id.map(str::trim) {
        Some(id) => {
            // It goes in a header.
            let fits = (1..=LONGEST_ID).contains(&id.len())
                && id.bytes().all(|one| one.is_ascii_alphanumeric());
            if !fits {
                return Err(IpcError::new("invalid_args", "that is no client ID"));
            }
            keychain::set(OWN_ID, id).await?;
            trackers.mal.use_own(Some(id.to_string()));
        }
        None => {
            keychain::delete(OWN_ID).await?;
            trackers.mal.use_own(None);
        }
    }
    status(db, trackers).await
}

/// `series_id_set`: the user says which entry of a tracker a series is, or that it is none. Returns its mode.
pub async fn set_id(
    db: &Db,
    series_id: i64,
    provider: Provider,
    id: Option<&str>,
) -> Result<Mode, IpcError> {
    let id = id
        .map(|id| id.trim().parse::<i64>().ok().filter(|id| *id > 0))
        .map(|id| id.ok_or_else(|| IpcError::new("invalid_args", "that is no ID")))
        .transpose()?;
    let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM series WHERE id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    let mode = mode.ok_or_else(|| IpcError::new("not_found", "that series is not known"))?;
    let mode = Mode::from_label(&mode);
    let unknown = id.is_none().then(|| Unknown {
        by: provider,
        at: now_ms(),
        user: true,
    });
    let set = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                if let Err(other) = ids::set(conn, series_id, mode, provider, id).await? {
                    return Ok(Err(other));
                }
                mark_unknown(conn, series_id, unknown.as_ref()).await?;
                // What is there may be of another entry: it is asked for again.
                sqlx::query("UPDATE series SET metadata_json = json_set(metadata_json, '$.detail.at', 0) WHERE id = ?1 AND json_type(metadata_json, '$.detail') = 'object'")
                    .bind(series_id)
                    .execute(&mut *conn)
                    .await?;
                Ok(Ok(()))
            })
        })
        .await?;
    set.map_err(|other| IpcError {
        details: Some(json!({ "seriesId": other })),
        ..IpcError::new("id_taken", "another series is that entry already")
    })?;
    Ok(mode)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::settings::Folders;

    #[tokio::test]
    async fn the_main_tracker_is_kept_and_myanimelist_needs_an_id() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let path = dir.path().join("settings.json");
        let store = SettingsStore::new(path.clone(), folders.clone());
        let trackers = Trackers::default();

        let now = status(&db, &trackers).await.unwrap();
        assert_eq!(
            (now.main, now.mal_client, now.map),
            (Main::Anilist, None, None)
        );
        let mal = &now.providers[1];
        assert_eq!(
            (mal.id, mal.ready, mal.why),
            (Main::Mal, false, Some("no_client_id"))
        );
        let refused = set_main(&db, &store, &trackers, Main::Mal)
            .await
            .unwrap_err();
        assert_eq!(refused.code, "tracker_unavailable");
        assert_eq!(db.main(), Main::Anilist);

        for wrong in ["", " ", "a b", "abc\r\nx: y", &"a".repeat(129)] {
            let e = set_client_id(&db, &trackers, Some(wrong))
                .await
                .unwrap_err();
            assert_eq!(e.code, "invalid_args");
        }
        let now = set_client_id(&db, &trackers, Some(" 0a1b ")).await.unwrap();
        assert_eq!(now.mal_client, Some("own"));
        assert!(!serde_json::to_string(&now).unwrap().contains("0a1b"));
        set_main(&db, &store, &trackers, Main::Mal).await.unwrap();

        // As when Enten starts again.
        let store = SettingsStore::new(path, folders);
        let trackers = Trackers::default();
        begin(&db, &trackers, store.get().await.unwrap().trackers.main).await;
        assert_eq!(
            (db.main(), trackers.mal.client()),
            (Main::Mal, Some(ClientId::Own))
        );
        let now = set_client_id(&db, &trackers, None).await.unwrap();
        assert_eq!((now.main, now.providers[1].ready), (Main::Mal, false));
    }

    #[tokio::test]
    async fn the_user_says_which_entry_a_series_is() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
                 (1, 'anime', 'One', '{\"detail\":{\"at\":5}}', 0, 0), (2, 'anime', 'Two', NULL, 0, 0)",
            ),
        )
        .await
        .unwrap();
        let meta = async || -> serde_json::Value {
            let raw: String = sqlx::query_scalar("SELECT metadata_json FROM series WHERE id = 1")
                .fetch_one(&db.reader)
                .await
                .unwrap();
            serde_json::from_str(&raw).unwrap()
        };
        let set = |series, id| set_id(&db, series, Provider::Kitsu, id);
        assert_eq!(set(1, Some("46474")).await.unwrap(), Mode::Anime);
        assert_eq!(meta().await["detail"]["at"], 0);
        let taken = set(2, Some("46474")).await.unwrap_err();
        assert_eq!(taken.code, "id_taken");
        assert_eq!(taken.details, Some(json!({ "seriesId": 1 })));
        assert_eq!(set(1, Some("-3")).await.unwrap_err().code, "invalid_args");
        assert_eq!(set(9, Some("3")).await.unwrap_err().code, "not_found");
        // None of its entries: it is not looked for again.
        set(1, None).await.unwrap();
        let unknown = meta().await["unknown"].clone();
        assert_eq!(
            (unknown["by"].as_str(), unknown["user"].as_bool()),
            (Some("kitsu"), Some(true))
        );
        set(2, Some("46474")).await.unwrap();
        set(1, Some("5")).await.unwrap();
        assert!(meta().await.get("unknown").is_none());
    }
}
