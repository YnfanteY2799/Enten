//! No window for the video on this system yet: `player_unsupported` comes first.

use tauri::AppHandle;

use super::Place;
use crate::error::IpcError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Surface;

impl Surface {
    pub async fn open(_app: &AppHandle) -> Result<Self, IpcError> {
        Err(IpcError::new(
            "player_unsupported",
            "Enten's own player is only for Windows so far",
        ))
    }

    pub fn number(self) -> isize {
        0
    }

    pub fn fit(self, _place: Place) {}

    pub async fn place(self, _app: &AppHandle, _part: Option<Place>) {}

    pub async fn show(self, _app: &AppHandle, _on: bool) {}

    pub async fn close(self, _app: &AppHandle) {}
}
