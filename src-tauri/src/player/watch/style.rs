//! How subtitles look (F44). Plain ones (`srt`) take all of it. Styled ones (`ass`) bring their own look, so only their size and
//! their height change, unless `force_style` is on.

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
    pub outline: bool,
    /// A dark box behind the lines.
    pub background: bool,
    /// Styled ones look like this too. Signs that are drawn onto the picture keep their place.
    pub force_style: bool,
}

impl Default for Style {
    fn default() -> Self {
        Self {
            size: 100.0,
            position: 100.0,
            font: String::new(),
            outline: true,
            background: false,
            force_style: false,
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
            (
                "sub-ass-override",
                if self.force_style { "force" } else { "scale" }.into(),
            ),
            ("sub-font", font.into()),
            (
                "sub-outline-size",
                if self.outline { "1.65" } else { "0" }.into(),
            ),
            (
                "sub-border-style",
                if self.background {
                    "background-box"
                } else {
                    "outline-and-shadow"
                }
                .into(),
            ),
            (
                "sub-back-color",
                if self.background {
                    "#B0000000"
                } else {
                    "#00000000"
                }
                .into(),
            ),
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
    fn an_outline_or_a_box_or_neither() {
        let usual = read("{}");
        assert!(has(&usual, "sub-outline-size", "1.65"));
        assert!(has(&usual, "sub-border-style", "outline-and-shadow"));
        let boxed = read(r#"{"outline":false,"background":true}"#);
        assert!(has(&boxed, "sub-outline-size", "0"));
        assert!(has(&boxed, "sub-border-style", "background-box"));
        assert!(has(&boxed, "sub-ass-override", "scale"));
        let forced = read(r#"{"forceStyle":true}"#);
        assert!(has(&forced, "sub-ass-override", "force"));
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
