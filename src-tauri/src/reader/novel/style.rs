//! The little of a book's own style that carries meaning: what is centred, slanted, set apart or marked with dots (`docs/reference/novel.md` §6).
//! Fonts, colours and sizes are never looked at, and nothing a style points at is ever loaded.

use std::collections::HashMap;

/// More rules than any book needs.
const MOST_RULES: usize = 20_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    Start,
    Center,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Height {
    Line,
    Above,
    Below,
}

/// What a rule says. `None`: nothing about it.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Rule {
    pub italic: Option<bool>,
    pub bold: Option<bool>,
    pub caps: Option<bool>,
    pub dots: Option<bool>,
    pub strike: Option<bool>,
    pub height: Option<Height>,
    pub align: Option<Align>,
    /// How far from the left, in letters.
    pub left: Option<f32>,
    pub hidden: Option<bool>,
    pub unmarked: Option<bool>,
    pub pre: Option<bool>,
}

impl Rule {
    /// `other` comes later, so it wins.
    pub fn with(self, other: Self) -> Self {
        Self {
            italic: other.italic.or(self.italic),
            bold: other.bold.or(self.bold),
            caps: other.caps.or(self.caps),
            dots: other.dots.or(self.dots),
            strike: other.strike.or(self.strike),
            height: other.height.or(self.height),
            align: other.align.or(self.align),
            left: other.left.or(self.left),
            hidden: other.hidden.or(self.hidden),
            unmarked: other.unmarked.or(self.unmarked),
            pre: other.pre.or(self.pre),
        }
    }

    /// What is between the braces, or in a `style`.
    pub fn of(text: &str) -> Self {
        let mut rule = Self::default();
        // Both move it to the right.
        let (mut margin, mut padding) = (None, None);
        for one in text.split(';') {
            let Some((name, value)) = one.split_once(':') else {
                continue;
            };
            let name = name.trim().to_ascii_lowercase();
            let value = value.trim().to_ascii_lowercase();
            let value = value.trim_end_matches("!important").trim_end();
            let name = name
                .strip_prefix("-webkit-")
                .or_else(|| name.strip_prefix("-epub-"))
                .unwrap_or(&name);
            match name {
                "font-style" => rule.italic = Some(value != "normal"),
                "font-weight" => {
                    let heavy = value.parse::<u32>().map(|weight| weight >= 600);
                    rule.bold = Some(heavy.unwrap_or(value.starts_with("bold")));
                }
                "font-variant" | "font-variant-caps" => {
                    rule.caps = Some(value.contains("small-caps"));
                }
                "text-emphasis" | "text-emphasis-style" => rule.dots = Some(value != "none"),
                "text-decoration" | "text-decoration-line" => {
                    rule.strike = Some(value.contains("line-through"));
                }
                "vertical-align" => {
                    rule.height = Some(match value {
                        "super" | "text-top" | "top" => Height::Above,
                        "sub" => Height::Below,
                        _ => Height::Line,
                    });
                }
                "text-align" => {
                    rule.align = Some(match value {
                        "center" => Align::Center,
                        "right" | "end" => Align::Right,
                        _ => Align::Start,
                    });
                }
                "margin-left" => margin = length(value),
                "padding-left" => padding = length(value),
                "margin" => margin = left_of(value),
                "padding" => padding = left_of(value),
                "display" => rule.hidden = Some(value == "none"),
                "list-style" | "list-style-type" => rule.unmarked = Some(value.contains("none")),
                "white-space" => rule.pre = Some(value.starts_with("pre")),
                _ => {}
            }
        }
        if margin.is_some() || padding.is_some() {
            rule.left = Some(margin.unwrap_or(0.0) + padding.unwrap_or(0.0));
        }
        rule
    }
}

/// In letters. A line has about forty.
fn length(value: &str) -> Option<f32> {
    let end = value
        .find(|c: char| !c.is_ascii_digit() && !matches!(c, '.' | '-' | '+'))
        .unwrap_or(value.len());
    let (number, unit) = value.split_at(end);
    let number: f32 = number.parse().ok()?;
    let letters = match unit.trim() {
        "em" | "rem" => number,
        "ex" | "ch" => number / 2.0,
        "%" | "vw" => number * 0.4,
        "px" => number / 16.0,
        "pt" => number / 12.0,
        "mm" => number / 4.2,
        "cm" => number / 0.42,
        "in" => number * 6.0,
        _ => 0.0,
    };
    Some(if letters.is_finite() {
        letters.clamp(0.0, 40.0)
    } else {
        0.0
    })
}

/// `margin: 1em 2em`.
fn left_of(value: &str) -> Option<f32> {
    let all: Vec<&str> = value.split_whitespace().collect();
    let left = match all.len() {
        0 => return None,
        1 => all[0],
        2 | 3 => all[1],
        _ => all[3],
    };
    length(left)
}

/// The rules for one element, one class, or a class of an element. All that goes through others is left out.
#[derive(Debug, Clone, Default)]
pub struct Styles {
    rules: HashMap<String, Rule>,
}

impl Styles {
    pub fn of(css: &str) -> Self {
        let mut styles = Self::default();
        let css = without_comments(css);
        let mut rest = css.as_str();
        while let Some(open) = rest.find('{') {
            // What stands before it without braces, `@import` for example, ends with a semicolon.
            let head = rest[..open].rsplit(';').next().unwrap_or_default().trim();
            let inside = &rest[open + 1..];
            if head.starts_with('@') {
                rest = after_block(inside);
                continue;
            }
            let close = inside.find('}').unwrap_or(inside.len());
            let rule = Rule::of(&inside[..close]);
            for selector in head.split(',').map(str::trim) {
                if rule != Rule::default() && is_plain(selector) {
                    if styles.rules.len() >= MOST_RULES {
                        return styles;
                    }
                    // A tag has no capital letters. A class can.
                    let key = match selector.split_once('.') {
                        Some((tag, class)) => format!("{}.{class}", tag.to_ascii_lowercase()),
                        None => selector.to_ascii_lowercase(),
                    };
                    let own = styles.rules.entry(key).or_default();
                    *own = own.with(rule);
                }
            }
            rest = inside.get(close + 1..).unwrap_or_default();
        }
        styles
    }

    /// What it says about an element, the most exact last.
    pub fn about<'a>(&self, tag: &str, classes: impl Iterator<Item = &'a str> + Clone) -> Rule {
        if self.rules.is_empty() {
            return Rule::default();
        }
        let of = |key: &str| self.rules.get(key).copied().unwrap_or_default();
        let mut rule = of(tag);
        for class in classes.clone() {
            rule = rule.with(of(&format!(".{class}")));
        }
        for class in classes {
            rule = rule.with(of(&format!("{tag}.{class}")));
        }
        rule
    }
}

/// `p`, `.center` or `p.center`.
fn is_plain(selector: &str) -> bool {
    let fits = |c: char| c.is_alphanumeric() || matches!(c, '-' | '_' | '.');
    !selector.is_empty() && selector.chars().all(fits) && selector.matches('.').count() < 2
}

fn without_comments(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let mut rest = css;
    while let Some(start) = rest.find("/*") {
        out.push_str(&rest[..start]);
        rest = match rest[start + 2..].find("*/") {
            Some(end) => &rest[start + 2 + end + 2..],
            None => "",
        };
    }
    out.push_str(rest);
    out
}

/// What comes after a block with others in it.
fn after_block(inside: &str) -> &str {
    let mut deep = 1;
    for (at, byte) in inside.bytes().enumerate() {
        match byte {
            b'{' => deep += 1,
            b'}' => deep -= 1,
            _ => {}
        }
        if deep == 0 {
            return &inside[at + 1..];
        }
    }
    ""
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_carries_meaning_is_read() {
        let styles = Styles::of(
            "@charset \"utf-8\"; @import url(http://x/y.css);\n\
             /* p { font-style: italic } */ @font-face { font-family: A; src: url(a.ttf) }\n\
             @media print { p { text-align: center } .x { display: none } }\n\
             P.Mid, .mid { text-align: center; background: url(http://x/z.png) }\n\
             .it { font-style: italic !important } p .it { font-weight: bold }\n\
             .letter { margin: 1em 5% 0 2em; padding-left: 12pt } .dot { -epub-text-emphasis-style: sesame }\n\
             b { font-weight: 400 } .heavy { font-weight: 700 }",
        );
        let of = |tag: &str, classes: &[&str]| styles.about(tag, classes.iter().copied());
        assert_eq!(of("p", &[]), Rule::default());
        assert_eq!(of("p", &["Mid"]).align, Some(Align::Center));
        assert_eq!(of("div", &["Mid"]).align, None);
        assert_eq!(of("div", &["mid"]).align, Some(Align::Center));
        let slanted = of("p", &["it"]);
        assert_eq!((slanted.italic, slanted.bold), (Some(true), None));
        assert_eq!(of("p", &["letter"]).left, Some(3.0));
        assert_eq!(of("span", &["dot"]).dots, Some(true));
        assert_eq!(of("b", &["heavy"]).bold, Some(true));
        assert_eq!(of("b", &[]).bold, Some(false));
    }

    #[test]
    fn one_that_is_cut_off_does_no_harm() {
        for css in [
            "p {",
            "p { font-style",
            "@media { p {",
            "/* p",
            "}}}{",
            "a{}b",
            ".é { x",
        ] {
            Styles::of(css);
        }
        assert_eq!(length("1e999em"), Some(0.0));
        assert_eq!(length("-3em"), Some(0.0));
        assert_eq!(length("auto"), None);
    }
}
