//! The built-in player (M18, F37, F108). Contract: `docs/reference/player.md`.

mod kinds;

pub use self::kinds::{KINDS as VIDEO_KINDS, is_video_name};
