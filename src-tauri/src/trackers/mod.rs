//! Who tells Enten about series, and what each of them calls one. Contract: `docs/reference/trackers-rules.md`.
//!
//! [`anilist`] is the only tracker so far, and the only place that has an address of it. [`ids`] keeps the IDs of all of them.

pub mod anilist;
pub mod ids;
pub mod media;

use serde::{Deserialize, Serialize};

use crate::error::IpcError;

/// A tracker that has IDs. *Local* has none, so it is not here.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[default]
    Anilist,
    Mal,
    Kitsu,
}

impl Provider {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Anilist => "anilist",
            Self::Mal => "mal",
            Self::Kitsu => "kitsu",
        }
    }
}

/// `SeriesRef` in `ipc.md`: a series by the ID a tracker has for it. For MyAnimeList and Kitsu it only counts with a mode.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct SeriesRef {
    pub provider: Provider,
    pub id: String,
}

impl SeriesRef {
    pub fn new(provider: Provider, id: i64) -> Self {
        Self {
            provider,
            id: id.to_string(),
        }
    }

    pub fn anilist(id: i64) -> Self {
        Self::new(Provider::Anilist, id)
    }

    /// AniList's ID. `None` when it is one of another tracker.
    pub fn anilist_id(&self) -> Option<i64> {
        (self.provider == Provider::Anilist)
            .then(|| self.id.parse().ok())
            .flatten()
    }

    /// What has to be asked of a tracker that Enten does not talk to yet.
    pub fn unavailable(&self) -> IpcError {
        IpcError::new(
            "tracker_unavailable",
            format!("{} cannot be asked", self.provider.as_str()),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_ref_reads_and_writes_as_the_contract_has_it() {
        let one: SeriesRef = serde_json::from_str(r#"{"provider":"mal","id":"5"}"#).unwrap();
        assert_eq!(one, SeriesRef::new(Provider::Mal, 5));
        assert_eq!(one.anilist_id(), None);
        assert_eq!(SeriesRef::anilist(7).anilist_id(), Some(7));
        assert_eq!(
            serde_json::to_string(&SeriesRef::anilist(7)).unwrap(),
            r#"{"provider":"anilist","id":"7"}"#
        );
        assert!(serde_json::from_str::<SeriesRef>(r#"{"provider":"local","id":"5"}"#).is_err());
    }
}
