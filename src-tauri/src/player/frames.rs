//! Continue frames (F160): the picture an episode was left at, one for each that is not finished.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use super::control::Control;
use super::watch::probe::Prober;
use crate::db::{Db, Priority};

/// As wide as VLC and mpv make them for most episodes.
const WIDE: u32 = 1280;

/// For a player that gives no picture: Enten opens the file for a moment and takes it itself.
pub(super) struct Spare<'a> {
    /// Enten's libmpv, when it is there.
    pub library: Option<&'a Path>,
    pub file: &'a Path,
    pub at_s: f64,
}

impl Spare<'_> {
    async fn picture(&self, folder: &Path) -> Option<PathBuf> {
        let mut prober = Prober::new(self.library?).ok()?;
        prober.open_for_frames(self.file, WIDE).await.ok()?;
        let path = folder.join("frame.jpg");
        prober.frame(self.at_s, &path).await.then_some(path)
    }
}

/// Takes a new picture and puts it in the place of the last one.
pub(super) async fn take(
    db: &Db,
    control: &Control,
    folder: &Path,
    unit_id: i64,
    spare: Spare<'_>,
) -> Option<PathBuf> {
    // The player gets a folder of its own, so whatever appears there is the picture.
    let fresh = folder.join(format!("new-{unit_id}"));
    let _ = tokio::fs::remove_dir_all(&fresh).await;
    tokio::fs::create_dir_all(&fresh).await.ok()?;
    let kept = folder.join(format!("{unit_id}.jpg"));
    let picture = if control.takes_pictures() {
        control.picture(&fresh).await
    } else {
        spare.picture(&fresh).await
    };
    let taken = match picture {
        Some(taken) => tokio::fs::rename(taken, &kept).await.is_ok(),
        None => false,
    };
    let _ = tokio::fs::remove_dir_all(&fresh).await;
    if !taken {
        return None;
    }
    let saved = db
        .execute(
            Priority::Background,
            sqlx::query("UPDATE progress SET frame_path = ?2 WHERE unit_id = ?1 AND completed = 0")
                .bind(unit_id)
                .bind(kept.to_string_lossy().into_owned()),
        )
        .await;
    if let Err(e) = saved {
        tracing::warn!(error = %e, "keeping the picture of an episode failed");
    }
    Some(kept)
}

/// Deletes the pictures nobody needs any more: of what was watched since, by a player or by hand.
pub(super) async fn sweep(db: &Db, folder: &Path) {
    if let Err(e) = clear(db, folder).await {
        tracing::warn!(error = %e, "tidying the pictures of episodes failed");
    }
}

async fn clear(db: &Db, folder: &Path) -> anyhow::Result<()> {
    db.execute(
        Priority::Background,
        sqlx::query(
            "UPDATE progress SET frame_path = NULL WHERE completed = 1 AND frame_path IS NOT NULL",
        ),
    )
    .await?;
    let kept: Vec<i64> =
        sqlx::query_scalar("SELECT unit_id FROM progress WHERE frame_path IS NOT NULL")
            .fetch_all(&db.reader)
            .await?;
    let kept: HashSet<String> = kept.into_iter().map(|id| format!("{id}.jpg")).collect();
    let mut files = match tokio::fs::read_dir(folder).await {
        Ok(files) => files,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e.into()),
    };
    while let Some(file) = files.next_entry().await? {
        let name = file.file_name().to_string_lossy().into_owned();
        // Only what `take` makes. Another episode may be playing, so its folder stays.
        if name.ends_with(".jpg") && !kept.contains(&name) {
            tokio::fs::remove_file(file.path()).await?;
        }
    }
    Ok(())
}
