//! How subtitles look (F44). Plain ones (`srt`) take all of it. Styled ones (`ass`) bring their own look, so only their size and
//! their height change.

use serde::Deserialize;

/// `player.subtitles`, as the page sends it too.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Style {
    /// Percent.
    pub size: f64,
    /// Percent of the height of the picture. 100: at the bottom.
    pub position: f64,
    /// Empty: mpv's own.
    pub font: String,
}

impl Default for Style {
    fn default() -> Self {
        Self {
            size: 100.0,
            position: 100.0,
            font: String::new(),
        }
    }
}

impl Style {
    /// The options of mpv.
    pub(super) fn options(&self) -> Vec<(&'static str, String)> {
        let within = |value: f64, from: f64, to: f64| {
            if value.is_finite() {
                value.clamp(from, to)
            } else {
                100.0
            }
        };
        let font = self.font.trim();
        let font = if font.is_empty() { "sans-serif" } else { font };
        let size = within(self.size, 50.0, 250.0) / 100.0;
        vec![
            ("sub-scale", format!("{size:.2}")),
            (
                "sub-pos",
                format!("{:.0}", within(self.position, 0.0, 100.0)),
            ),
            ("sub-font", font.into()),
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(json: &str) -> Vec<(&'static str, String)> {
        serde_json::from_str::<Style>(json).unwrap().options()
    }

    fn has(options: &[(&str, String)], name: &str, value: &str) -> bool {
        options
            .iter()
            .any(|(key, now)| *key == name && now == value)
    }

    #[test]
    fn size_and_height_stay_within_reach() {
        let usual = read("{}");
        assert!(has(&usual, "sub-scale", "1.00") && has(&usual, "sub-pos", "100"));
        let far = read(r#"{"size":9000,"position":-5}"#);
        assert!(has(&far, "sub-scale", "2.50") && has(&far, "sub-pos", "0"));
        assert!(has(&usual, "sub-font", "sans-serif"));
        assert!(has(&read(r#"{"font":" Georgia "}"#), "sub-font", "Georgia"));
    }
}
