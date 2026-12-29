//! The built-in player (M18, F37, F108). Contract: `docs/reference/player.md`.

mod anime4k;
mod gpu;
mod kinds;
mod marks;
mod mpv;
mod opened;
#[cfg_attr(not(windows), path = "surface_none.rs")]
mod surface;
mod tracks;

pub use self::kinds::{KINDS as VIDEO_KINDS, is_video_name};
pub use self::marks::{MarkType, SkipMark};
pub use self::tracks::{Track, TrackKind};
