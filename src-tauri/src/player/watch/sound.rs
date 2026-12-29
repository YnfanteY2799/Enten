//! What happens to the sound on its way out (F147): louder than the file, and voices that stand out.
//!
//! Trap: mpv puts its own volume after its filters. Louder than 100 % there would be cut off flat, so that part is done here,
//! before a limiter, and mpv's volume stays at 100 % at most.

use serde::{Deserialize, Serialize};

/// How much voices stand out from music and effects.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Dialogue {
    #[default]
    Off,
    More,
    Most,
}

impl Dialogue {
    /// Less rumble and more of what makes speech clear (2 to 4 kHz), then quiet and loud closer together.
    fn steps(self) -> &'static [&'static str] {
        match self {
            Self::Off => &[],
            Self::More => &[
                "highpass=f=60",
                "equalizer=f=250:t=q:w=1:g=-2",
                "equalizer=f=2600:t=q:w=0.9:g=4",
                "acompressor=threshold=0.05:ratio=3:attack=15:release=250:makeup=2",
            ],
            Self::Most => &[
                "highpass=f=80",
                "equalizer=f=250:t=q:w=1:g=-3",
                "equalizer=f=2600:t=q:w=0.8:g=7",
                "acompressor=threshold=0.03:ratio=5:attack=10:release=250:makeup=3",
            ],
        }
    }
}

/// The name of the filter in mpv.
pub(super) const LABEL: &str = "enten";
/// The part of it that changes with every step of the volume.
pub(super) const GAIN: &str = "volume@gain";
/// Nothing gets louder than this, whatever comes before it.
const LIMITER: &str = "alimiter=limit=0.95:attack=5:release=60:level=disabled";
pub(super) const LOUDEST: f64 = 200.0;

/// 150 % is about twice as loud on paper (7 dB), 200 % 12 dB.
pub(super) fn gain(percent: f64) -> f64 {
    (percent.clamp(100.0, LOUDEST) / 100.0).powi(2)
}

/// `af` of mpv. Empty: the sound is left as it is.
pub(super) fn filters(percent: f64, dialogue: Dialogue) -> String {
    if percent <= 100.0 && dialogue == Dialogue::Off {
        return String::new();
    }
    let mut steps: Vec<String> = dialogue.steps().iter().map(|&step| step.into()).collect();
    steps.push(format!("{GAIN}={:.4}", gain(percent)));
    steps.push(LIMITER.into());
    format!("@{LABEL}:lavfi=[{}]", steps.join(","))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_is_louder_than_the_file_goes_through_a_filter() {
        assert_eq!(filters(0.0, Dialogue::Off), "");
        assert_eq!(filters(100.0, Dialogue::Off), "");
        let louder = filters(150.0, Dialogue::Off);
        assert!(louder.starts_with("@enten:lavfi=[volume@gain=2.2500,alimiter="));
        assert_eq!(gain(200.0), 4.0);
        assert_eq!(gain(900.0), 4.0);
        assert_eq!(gain(60.0), 1.0);
    }

    #[test]
    fn voices_come_before_the_volume_and_the_limiter_is_last() {
        for level in [Dialogue::More, Dialogue::Most] {
            let both = filters(120.0, level);
            let voices = both.find("acompressor").unwrap();
            let gain = both.find(GAIN).unwrap();
            assert!(voices < gain && gain < both.find("alimiter").unwrap());
            assert!(filters(50.0, level).contains("volume@gain=1.0000"));
        }
    }
}
