//! A better version arrived: the one that Enten fetched before goes to the recycle bin.

use tauri::Manager;

use super::Hands;
use crate::db::Db;
use crate::error::IpcError;
use crate::library::Library;
use crate::player::watch::Watching;

/// The files that have a better one beside them now. Only what Enten fetched by itself, and nothing that was begun.
pub async fn outdated(db: &Db) -> Result<Vec<i64>, IpcError> {
    let ids = sqlx::query_scalar(
        "SELECT f.id FROM auto_units a \
         JOIN units u ON u.series_id = a.series_id AND u.kind = a.kind AND u.number = a.number \
         JOIN files f ON f.unit_id = u.id AND f.missing_at IS NULL \
         JOIN torrents old ON old.id = f.torrent_id AND old.picked_by IS NOT NULL AND old.infohash <> a.infohash \
         WHERE a.state = 'taken' AND a.replaced_at IS NOT NULL \
           AND EXISTS (SELECT 1 FROM files n JOIN torrents t ON t.id = n.torrent_id \
                       WHERE n.unit_id = u.id AND n.missing_at IS NULL AND t.infohash = a.infohash) \
           AND NOT EXISTS (SELECT 1 FROM progress p WHERE p.unit_id = u.id AND (p.completed = 1 OR p.fraction > 0 OR p.page > 0)) \
           AND NOT EXISTS (SELECT 1 FROM cleanup_keep k WHERE k.unit_id = u.id) \
         ORDER BY f.id",
    )
    .fetch_all(&db.reader)
    .await?;
    Ok(ids)
}

/// Sends them to the bin. What is played or shared stays until a later look.
pub async fn settle(hands: &Hands<'_>) -> Result<(), IpcError> {
    let Some(app) = hands.app else {
        return Ok(());
    };
    if app
        .try_state::<Watching>()
        .is_some_and(|watching| watching.is_playing())
    {
        return Ok(());
    }
    let Some(library) = app.try_state::<Library>() else {
        return Ok(());
    };
    let files = outdated(hands.db).await?;
    if files.is_empty() {
        return Ok(());
    }
    library.replace_old(app, hands.db, &files).await
}
