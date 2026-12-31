//! Where subtitles belong (F44): when their lines are there is laid over when somebody speaks, at every distance.
//!
//! Nothing is understood and nothing leaves the computer. Voices are louder than what is around them, and each line begins
//! and ends with one, so hundreds of lines fit at one place only. When no place is clearly better than the others, there is
//! no answer: subtitles of another episode never get one.
//!
//! Tried on 26 real episodes with their own subtitles moved by up to a minute or made for another speed: each came back to
//! within 0.2 s. The lines of 208 wrong episodes were all refused.

use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};
use std::sync::Arc;

/// What the sound has to come in: one channel, 16 bits. Voices need no more.
pub(super) const RATE: u32 = 8000;
/// One number for this many samples: 20 ms.
const STEP: usize = 160;
const PER_S: f64 = RATE as f64 / STEP as f64;
/// Below this there is mostly music and rumble.
const LOWEST_HZ: f64 = 250.0;
/// How loud it is counts beside what is around it, this long.
const AROUND_S: f64 = 8.0;
/// So far from where they are now they are looked for.
const REACH_S: f64 = 120.0;
/// Lines come this much before the voice, so that they can be read. Measured on the episodes above.
const EARLY_S: f64 = 0.07;
/// What is shown longer is a sign, or a name in the corner.
const LINE_S: std::ops::RangeInclusive<f64> = 0.2..=12.0;
/// Films are made with 24 pictures a second and 24000 / 1001, and television in Europe plays them with 25.
const FILM: f64 = 24000.0 / 1001.0;
const SPEEDS: [f64; 7] = [
    1.0,
    25.0 / FILM,
    FILM / 25.0,
    24.0 / FILM,
    FILM / 24.0,
    25.0 / 24.0,
    24.0 / 25.0,
];
/// Another speed has to fit this much better. Where it is right it is 18 % and more.
const BETTER: f64 = 1.04;
/// How far the best place stands out from the others: right ones 10 and more, wrong ones 5 at most.
const CLEAR: f64 = 7.5;
/// The second best place, as a part of the best.
const SECOND: f64 = 0.6;
/// For a third of the video, which has fewer lines.
const CLEAR_PART: f64 = 5.5;
/// Two parts of the video want places that are this far from each other: it is another cut.
const APART_S: f64 = 0.6;
/// A third shorter than this says nothing.
const PART_S: f64 = 180.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Place {
    /// A line belongs at its own time, times `speed`, plus `later_s`.
    Fits {
        later_s: f64,
        speed: f64,
    },
    /// The beginning belongs somewhere else than the end.
    OtherCut,
    Unsure,
}

/// `sound` is as [`RATE`] says and begins `from_s` into the video. `lines` are from where to where each one is there.
pub(super) fn place(sound: &[u8], from_s: f64, lines: &[(f64, f64)]) -> Place {
    let voice = voice(sound);
    if voice.len() < STEP {
        return Place::Unsure;
    }
    let scale = Scale::new(&voice);
    let there = |speed| there(voice.len(), from_s, lines, speed);
    let mut best = (1.0, scale.lay(&voice, &there(1.0)));
    let plain = best.1.height;
    for speed in SPEEDS.into_iter().skip(1) {
        let peak = scale.lay(&voice, &there(speed));
        if peak.height > plain * BETTER && peak.height > best.1.height {
            best = (speed, peak);
        }
    }
    let (speed, peak) = best;
    let there = there(speed);
    let third = voice.len() / 3;
    if third as f64 >= PART_S * PER_S {
        let sure: Vec<f64> = (0..3)
            .map(|at| at * third..(at + 1) * third)
            .map(|part| scale.lay(&only(&voice, part.clone()), &only(&there, part)))
            .filter(|peak| peak.clear >= CLEAR_PART)
            .map(|peak| peak.later_s)
            .collect();
        let first = sure.iter().copied().fold(f64::INFINITY, f64::min);
        let last = sure.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        if last - first >= APART_S {
            return Place::OtherCut;
        }
    }
    if peak.clear < CLEAR || peak.second > SECOND {
        return Place::Unsure;
    }
    Place::Fits {
        later_s: peak.later_s - EARLY_S,
        speed,
    }
}

/// How much louder it is than what is around it, every 20 ms.
fn voice(sound: &[u8]) -> Vec<f32> {
    // A high-pass of the second order.
    let turn = std::f64::consts::TAU * LOWEST_HZ / f64::from(RATE);
    let (sin, cos) = turn.sin_cos();
    let wide = sin * std::f64::consts::FRAC_1_SQRT_2;
    let whole = 1.0 + wide;
    let (b0, b1) = ((1.0 + cos) / 2.0 / whole, -(1.0 + cos) / whole);
    let (a1, a2) = (-2.0 * cos / whole, (1.0 - wide) / whole);
    let (mut x1, mut x2, mut y1, mut y2) = (0.0, 0.0, 0.0, 0.0);
    let mut loud = Vec::with_capacity(sound.len() / 2 / STEP);
    for piece in sound.as_chunks::<{ STEP * 2 }>().0 {
        let mut sum = 0.0;
        for two in piece.as_chunks::<2>().0 {
            let x = f64::from(i16::from_le_bytes(*two));
            let y = b0 * (x + x2) + b1 * x1 - a1 * y1 - a2 * y2;
            (x2, x1, y2, y1) = (x1, x, y1, y);
            sum += y * y;
        }
        // Silence is not less than very quiet.
        loud.push((sum + 20.0).ln());
    }
    let mut sums = Vec::with_capacity(loud.len() + 1);
    sums.push(0.0);
    for one in &loud {
        sums.push(sums[sums.len() - 1] + one);
    }
    let half = (AROUND_S * PER_S / 2.0) as usize;
    loud.iter()
        .enumerate()
        .map(|(at, one)| {
            let (from, to) = (at.saturating_sub(half), (at + half).min(loud.len()));
            let around = (sums[to] - sums[from]) / (to - from).max(1) as f64;
            (one - around).clamp(-3.0, 3.0) as f32
        })
        .collect()
}

/// 1 while a line is there.
fn there(count: usize, from_s: f64, lines: &[(f64, f64)], speed: f64) -> Vec<f32> {
    let mut out = vec![0.0; count];
    let at = |s: f64| (((s * speed - from_s) * PER_S).max(0.0) as usize).min(count);
    for (from, to) in lines {
        if LINE_S.contains(&((to - from) * speed)) {
            out[at(*from)..at(*to)].fill(1.0);
        }
    }
    out
}

/// Nothing outside this part.
fn only(row: &[f32], part: std::ops::Range<usize>) -> Vec<f32> {
    let mut out = vec![0.0; row.len()];
    let inside = &row[part.clone()];
    let middle = inside.iter().sum::<f32>() / inside.len().max(1) as f32;
    for (to, from) in out[part].iter_mut().zip(inside) {
        // Never exactly 0, which is what lies outside.
        *to = from - middle;
    }
    out
}

struct Peak {
    /// The lines belong this much later.
    later_s: f64,
    height: f64,
    /// In deviations of all other places.
    clear: f64,
    /// The highest of the others, beside this one.
    second: f64,
}

/// Lays two rows over each other at every distance at once.
struct Scale {
    size: usize,
    there: Arc<dyn Fft<f32>>,
    back: Arc<dyn Fft<f32>>,
}

impl Scale {
    fn new(row: &[f32]) -> Self {
        let reach = (REACH_S * PER_S) as usize;
        let size = (row.len() + reach + 1).next_power_of_two();
        let mut planner = FftPlanner::new();
        Self {
            size,
            there: planner.plan_fft_forward(size),
            back: planner.plan_fft_inverse(size),
        }
    }

    fn turned(&self, row: &[f32]) -> (Vec<Complex<f32>>, f64) {
        let middle = row.iter().sum::<f32>() / row.len().max(1) as f32;
        let mut out: Vec<_> = row
            .iter()
            .map(|one| Complex::new(one - middle, 0.0))
            .collect();
        let strong = out.iter().map(|one| f64::from(one.re * one.re)).sum();
        out.resize(self.size, Complex::default());
        self.there.process(&mut out);
        (out, strong)
    }

    fn lay(&self, voice: &[f32], lines: &[f32]) -> Peak {
        let (mut both, one) = self.turned(voice);
        let (other, two) = self.turned(lines);
        for (a, b) in both.iter_mut().zip(&other) {
            *a *= b.conj();
        }
        self.back.process(&mut both);
        let reach = (REACH_S * PER_S) as usize;
        let strong = (one * two).sqrt().max(1e-9) * self.size as f64;
        // From the earliest place to the latest.
        let all: Vec<f64> = (0..=2 * reach)
            .map(|at| (at + self.size - reach) % self.size)
            .map(|at| f64::from(both[at].re) / strong)
            .collect();
        let best = (0..all.len()).max_by(|a, b| all[*a].total_cmp(&all[*b]));
        let best = best.unwrap_or(reach);
        let near = (1.5 * PER_S) as usize;
        let others = || {
            all.iter()
                .enumerate()
                .filter(|(at, _)| at.abs_diff(best) > near)
                .map(|(_, one)| *one)
        };
        let count = others().count().max(1) as f64;
        let middle = others().sum::<f64>() / count;
        let wide = others().map(|one| (one - middle).powi(2)).sum::<f64>() / count;
        let height = all[best];
        Peak {
            later_s: (best as f64 - reach as f64) / PER_S,
            height,
            clear: (height - middle) / wide.sqrt().max(1e-9),
            second: others().fold(0.0, f64::max) / height.max(1e-9),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Numbers from 0 to 1 without any order, always the same ones.
    fn dice(mut seed: u64) -> impl FnMut() -> f64 {
        move || {
            seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mixed = (seed ^ (seed >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
            let mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
            (mixed >> 40) as f64 / (1u64 << 24) as f64
        }
    }

    /// When somebody speaks, for so many seconds.
    fn talk(seed: u64, seconds: f64) -> Vec<(f64, f64)> {
        let mut roll = dice(seed);
        let mut now = 2.0;
        let mut out = Vec::new();
        while now < seconds - 6.0 {
            let long = 0.8 + roll() * 3.5;
            out.push((now, now + long));
            now += long + 0.3 + roll() * roll() * 12.0;
        }
        out
    }

    /// Music all the time, and a voice over it.
    fn sound(spoken: &[(f64, f64)], seconds: f64) -> Vec<u8> {
        let mut roll = dice(99);
        let mut out = vec![0.0; (seconds * f64::from(RATE)) as usize];
        for (at, one) in out.iter_mut().enumerate() {
            let t = at as f64 / f64::from(RATE);
            let swell = 1.0 + (t / 7.0).sin() * 0.6;
            *one =
                swell * 900.0 * (t * 330.0 * std::f64::consts::TAU).sin() + (roll() - 0.5) * 600.0;
        }
        for (from, to) in spoken {
            let place = |s: f64| (s * f64::from(RATE)) as usize;
            for one in &mut out[place(*from)..place(*to)] {
                *one += (roll() - 0.5) * 9000.0;
            }
        }
        out.iter()
            .flat_map(|one| (*one as i16).to_le_bytes())
            .collect()
    }

    /// As in subtitles that need this to be right.
    fn wrong_by(spoken: &[(f64, f64)], later_s: f64, speed: f64) -> Vec<(f64, f64)> {
        let back = |s: f64| (s - later_s) / speed;
        spoken
            .iter()
            .map(|(from, to)| (back(*from), back(*to)))
            .collect()
    }

    fn near(found: Place, later_s: f64, speed: f64) {
        let Place::Fits {
            later_s: is,
            speed: fast,
        } = found
        else {
            panic!("{found:?}");
        };
        assert!((is + EARLY_S - later_s).abs() < 0.06, "{is}, not {later_s}");
        assert!((fast - speed).abs() < 1e-9, "{fast}, not {speed}");
    }

    #[test]
    fn lines_go_to_the_voices_they_belong_to() {
        let spoken = talk(1, 700.0);
        let heard = sound(&spoken, 700.0);
        for (later_s, speed) in [
            (0.0, 1.0),
            (8.3, 1.0),
            (-42.0, 1.0),
            (3.0, 25.0 / FILM),
            (-1.0, FILM / 25.0),
        ] {
            let lines = wrong_by(&spoken, later_s, speed);
            near(place(&heard, 0.0, &lines), later_s, speed);
        }
        // The sound begins later than the picture.
        near(place(&heard, 2.5, &spoken), 2.5, 1.0);
    }

    #[test]
    fn lines_of_something_else_have_no_place() {
        let spoken = talk(1, 700.0);
        let heard = sound(&spoken, 700.0);
        for seed in 2..6 {
            assert_eq!(place(&heard, 0.0, &talk(seed, 700.0)), Place::Unsure);
        }
        // A few signs, nothing at all, and no sound.
        assert_eq!(place(&heard, 0.0, &spoken[..4]), Place::Unsure);
        assert_eq!(place(&heard, 0.0, &[]), Place::Unsure);
        assert_eq!(place(&[], 0.0, &spoken), Place::Unsure);
        assert_eq!(place(&vec![0; heard.len()], 0.0, &spoken), Place::Unsure);
    }

    #[test]
    fn another_cut_is_seen() {
        let spoken = talk(1, 900.0);
        let heard = sound(&spoken, 900.0);
        let cut: Vec<_> = spoken
            .iter()
            .map(|(from, to)| {
                let gone = if *from > 450.0 { 10.0 } else { 0.0 };
                (from - gone, to - gone)
            })
            .collect();
        assert_eq!(place(&heard, 0.0, &cut), Place::OtherCut);
    }
}
