//! How the picture is shown (`player.md` §3, *The picture*): filling the window, larger, in another shape, and without the
//! stripes of old recordings. mpv does all of it on the screen; the file stays as it is.

use serde::{Deserialize, Serialize};

const WIDEST_ZOOM: f64 = 200.0;

/// What a series keeps, or a video outside the Library.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Picture {
    /// No black bars: what does not fit is cut off.
    pub fill: bool,
    /// Percent, from 100 on. For bars that are part of the video itself.
    pub zoom: f64,
    pub shape: Shape,
    pub lines: Lines,
}

/// Its width by its height.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum Shape {
    #[default]
    #[serde(rename = "file")]
    File,
    #[serde(rename = "4:3")]
    Tv,
    #[serde(rename = "16:9")]
    Wide,
    #[serde(rename = "2.35:1")]
    Cinema,
}

/// Television and DVDs often hold two half pictures in one, which show as stripes on everything that moves.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lines {
    /// Where the file says that it is like that.
    #[default]
    Auto,
    On,
    Off,
}

impl Default for Picture {
    fn default() -> Self {
        Self {
            fill: false,
            zoom: 100.0,
            shape: Shape::File,
            lines: Lines::Auto,
        }
    }
}

impl Picture {
    /// What it can be: nothing is smaller than its window.
    pub(super) fn sane(self) -> Self {
        let zoom = if self.zoom.is_finite() {
            self.zoom.clamp(100.0, WIDEST_ZOOM).round()
        } else {
            100.0
        };
        Self { zoom, ..self }
    }

    /// `None`: as usual, so nothing has to be kept.
    pub(super) fn kept(self) -> Option<String> {
        (self != Self::default())
            .then(|| serde_json::to_string(&self).ok())
            .flatten()
    }

    /// Those that a clip needs too.
    pub(super) fn of_the_file(&self) -> [(&'static str, String); 2] {
        let shape = match self.shape {
            Shape::File => "no",
            Shape::Tv => "4:3",
            Shape::Wide => "16:9",
            Shape::Cinema => "2.35:1",
        };
        let lines = match self.lines {
            Lines::Auto => "auto",
            Lines::On => "yes",
            Lines::Off => "no",
        };
        [
            ("video-aspect-override", shape.into()),
            ("deinterlace", lines.into()),
        ]
    }

    /// The options of mpv.
    pub(super) fn options(&self) -> Vec<(&'static str, String)> {
        let yes = |on: bool| if on { "yes" } else { "no" }.to_owned();
        // Each step of mpv's zoom is twice as large.
        let zoom = (self.sane().zoom / 100.0).log2();
        let mut options = vec![
            ("panscan", if self.fill { "1" } else { "0" }.to_owned()),
            ("video-zoom", format!("{zoom:.4}")),
            // Styled lines would be cut off with the edge of the picture. Signs stay on what they belong to.
            ("sub-ass-force-margins", yes(self.fill || zoom > 0.0)),
        ];
        options.extend(self.of_the_file());
        options
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(json: &str) -> Picture {
        serde_json::from_str(json).unwrap()
    }

    fn value(picture: Picture, name: &str) -> String {
        let options = picture.options();
        let found = options.iter().find(|(key, _)| *key == name);
        found.map(|(_, value)| value.clone()).unwrap()
    }

    #[test]
    fn as_usual_nothing_is_kept_and_only_real_stripes_are_cleaned() {
        let usual = read("{}");
        assert_eq!(usual, Picture::default());
        assert_eq!(usual.kept(), None);
        assert_eq!(value(usual, "deinterlace"), "auto");
        assert_eq!(value(usual, "panscan"), "0");
        assert_eq!(value(usual, "video-zoom"), "0.0000");
        assert_eq!(value(usual, "sub-ass-force-margins"), "no");
    }

    #[test]
    fn what_was_picked_is_kept_and_read_again() {
        let picked = read(r#"{"fill":true,"zoom":141.4,"shape":"4:3","lines":"on"}"#).sane();
        assert_eq!(read(&picked.kept().unwrap()), picked);
        assert_eq!(picked.zoom, 141.0);
        assert_eq!(value(picked, "video-aspect-override"), "4:3");
        assert_eq!(value(picked, "deinterlace"), "yes");
        assert_eq!(value(picked, "panscan"), "1");
        assert_eq!(value(picked, "sub-ass-force-margins"), "yes");
    }

    #[test]
    fn the_zoom_stays_within_reach() {
        assert_eq!(read(r#"{"zoom":9000}"#).sane().zoom, 200.0);
        assert_eq!(read(r#"{"zoom":5}"#).sane().zoom, 100.0);
        let twice = read(r#"{"zoom":200}"#);
        assert_eq!(value(twice, "video-zoom"), "1.0000");
    }
}
