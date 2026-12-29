//! Anime4K (F108): which shaders a preset has, when it may run, and one preset down when frames keep dropping.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Preset {
    #[default]
    Off,
    Fast,
    Balanced,
    Quality,
}

/// Why it is not the preset that was asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Held {
    Battery,
    Drops,
    Unsupported,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Applied {
    pub applied: Preset,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<Held>,
}

macro_rules! shader {
    ($name:literal) => {
        (
            concat!($name, ".glsl"),
            include_str!(concat!("shaders/Anime4K_", $name, ".glsl")),
        )
    };
}

type Shader = (&'static str, &'static str);
const CLAMP: Shader = shader!("Clamp_Highlights");
const RESTORE_S: Shader = shader!("Restore_CNN_S");
const RESTORE_M: Shader = shader!("Restore_CNN_M");
const RESTORE_VL: Shader = shader!("Restore_CNN_VL");
const UPSCALE_S: Shader = shader!("Upscale_CNN_x2_S");
const UPSCALE_M: Shader = shader!("Upscale_CNN_x2_M");
const UPSCALE_VL: Shader = shader!("Upscale_CNN_x2_VL");
const DOWN_2: Shader = shader!("AutoDownscalePre_x2");
const DOWN_4: Shader = shader!("AutoDownscalePre_x4");

/// Anime4K's own "mode A", in three sizes.
fn chain(preset: Preset) -> &'static [Shader] {
    match preset {
        Preset::Off => &[],
        Preset::Fast => &[CLAMP, RESTORE_S, UPSCALE_S, DOWN_2, DOWN_4, UPSCALE_S],
        Preset::Balanced => &[CLAMP, RESTORE_M, UPSCALE_M, DOWN_2, DOWN_4, UPSCALE_S],
        Preset::Quality => &[CLAMP, RESTORE_VL, UPSCALE_VL, DOWN_2, DOWN_4, UPSCALE_M],
    }
}

/// The shaders of a preset as files, which is how mpv takes them.
pub(super) fn files(preset: Preset, folder: &Path) -> std::io::Result<Vec<PathBuf>> {
    std::fs::create_dir_all(folder)?;
    chain(preset)
        .iter()
        .map(|(name, text)| {
            let path = folder.join(name);
            if std::fs::read(&path).ok().as_deref() != Some(text.as_bytes()) {
                std::fs::write(&path, text)?;
            }
            Ok(path)
        })
        .collect()
}

/// What the computer and the video are like.
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct Facts {
    pub height: i64,
    pub hdr: bool,
    pub on_battery: bool,
    pub off_on_battery: bool,
    pub integrated: bool,
}

pub(super) fn allowed(wanted: Preset, facts: Facts) -> Applied {
    let held = |applied, reason| Applied {
        applied,
        reason: Some(reason),
    };
    if wanted == Preset::Off {
        Applied {
            applied: wanted,
            reason: None,
        }
    } else if facts.hdr || facts.height >= 2160 {
        held(Preset::Off, Held::Unsupported)
    } else if facts.on_battery && facts.off_on_battery {
        held(Preset::Off, Held::Battery)
    } else if facts.integrated && wanted > Preset::Fast {
        held(Preset::Fast, Held::Unsupported)
    } else {
        Applied {
            applied: wanted,
            reason: None,
        }
    }
}

pub(super) fn one_down(preset: Preset) -> Preset {
    match preset {
        Preset::Quality => Preset::Balanced,
        Preset::Balanced => Preset::Fast,
        Preset::Fast | Preset::Off => Preset::Off,
    }
}

/// A switch drops a few frames itself.
const SETTLES: Duration = Duration::from_secs(2);
const EVERY: Duration = Duration::from_secs(1);
/// So many frames in a second, for so many seconds after one another, is too much.
const FRAMES: i64 = 3;
const SECONDS: u32 = 3;

/// Watches the frames that are dropped.
#[derive(Debug)]
pub(super) struct Drops {
    from: Instant,
    last: Option<(Instant, i64)>,
    bad: u32,
}

impl Drops {
    pub fn new(at: Instant) -> Self {
        Self {
            from: at,
            last: None,
            bad: 0,
        }
    }

    /// `total` is how many were dropped so far. `true`: the computer cannot keep up.
    pub fn see(&mut self, total: i64, at: Instant) -> bool {
        if at.duration_since(self.from) < SETTLES {
            return false;
        }
        let Some((since, before)) = self.last else {
            self.last = Some((at, total));
            return false;
        };
        if at.duration_since(since) < EVERY {
            return false;
        }
        self.last = Some((at, total));
        self.bad = if total - before >= FRAMES {
            self.bad + 1
        } else {
            0
        };
        self.bad >= SECONDS
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_steps_down_within_five_seconds_but_not_for_the_switch_itself() {
        let from = Instant::now();
        let at = |seconds: u64| from + Duration::from_secs(seconds);
        let mut drops = Drops::new(from);
        // The fifteen of the switch, then nothing.
        assert!(!drops.see(15, at(1)));
        for second in 2..9 {
            assert!(!drops.see(15, at(second)));
        }
        // Two bad seconds are a hiccup, three are not.
        assert!(!drops.see(20, at(9)));
        assert!(!drops.see(25, at(10)));
        assert!(!drops.see(25, at(11)));
        assert!(!drops.see(30, at(12)));
        assert!(!drops.see(35, at(13)));
        assert!(drops.see(40, at(14)));

        let mut slow = Drops::new(from);
        let noticed = (0..10).find(|second| slow.see(*second as i64 * 10, at(*second)));
        assert_eq!(noticed, Some(5));
    }

    #[test]
    fn it_runs_only_where_it_helps() {
        let facts = Facts {
            height: 1080,
            off_on_battery: true,
            ..Facts::default()
        };
        let of = |facts| {
            let got = allowed(Preset::Quality, facts);
            (got.applied, got.reason)
        };
        assert_eq!(of(facts), (Preset::Quality, None));
        let battery = Facts {
            on_battery: true,
            ..facts
        };
        assert_eq!(of(battery), (Preset::Off, Some(Held::Battery)));
        let kept = Facts {
            off_on_battery: false,
            ..battery
        };
        assert_eq!(of(kept), (Preset::Quality, None));
        assert_eq!(
            of(Facts { hdr: true, ..facts }),
            (Preset::Off, Some(Held::Unsupported))
        );
        assert_eq!(
            of(Facts {
                height: 2160,
                ..facts
            }),
            (Preset::Off, Some(Held::Unsupported))
        );
        let small = Facts {
            integrated: true,
            ..facts
        };
        assert_eq!(of(small), (Preset::Fast, Some(Held::Unsupported)));
    }

    #[test]
    fn the_shaders_are_written_once_and_mended() {
        let dir = tempfile::tempdir().unwrap();
        let paths = files(Preset::Quality, dir.path()).unwrap();
        assert_eq!(paths.len(), 6);
        std::fs::write(&paths[0], "broken").unwrap();
        files(Preset::Quality, dir.path()).unwrap();
        assert_eq!(std::fs::read_to_string(&paths[0]).unwrap(), CLAMP.1);
        assert!(files(Preset::Off, dir.path()).unwrap().is_empty());
        assert_eq!(one_down(one_down(one_down(Preset::Quality))), Preset::Off);
    }
}
