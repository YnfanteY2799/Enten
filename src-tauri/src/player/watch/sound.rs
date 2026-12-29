//! What happens to the sound on its way out (F147): louder than the file.
//!
//! Trap: mpv puts its own volume after its filters. Louder than 100 % there would be cut off flat, so that part is done here,
//! before a limiter, and mpv's volume stays at 100 % at most.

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
pub(super) fn filters(percent: f64) -> String {
    if percent <= 100.0 {
        return String::new();
    }
    let steps = [format!("{GAIN}={:.4}", gain(percent)), LIMITER.into()];
    format!("@{LABEL}:lavfi=[{}]", steps.join(","))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_is_louder_than_the_file_goes_through_a_filter() {
        assert_eq!(filters(0.0), "");
        assert_eq!(filters(100.0), "");
        let louder = filters(150.0);
        assert!(louder.starts_with("@enten:lavfi=[volume@gain=2.2500,alimiter="));
        assert_eq!(gain(200.0), 4.0);
        assert_eq!(gain(900.0), 4.0);
        assert_eq!(gain(60.0), 1.0);
    }
}
