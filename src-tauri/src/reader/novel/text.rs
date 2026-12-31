//! One file of a book as a plain list of paragraphs, headings and pictures (`docs/reference/novel.md` §6). This list is all the window gets:
//! no markup, no style, no script and no address of the book goes any further than here.

use std::collections::HashSet;
use std::sync::Arc;

use ego_tree::NodeId;
use ego_tree::iter::Edge;
use scraper::{Html, Node, node::Element};
use serde::Serialize;

use super::style::{Align, Height, Rule, Styles};

/// A table inside a table inside a table is only its text.
const MOST_TABLES: u8 = 2;
/// Tags inside of each other. Nobody writes more than a few dozen.
const MOST_DEEP: usize = 200;
/// Tags in one file.
pub const MOST_TAGS: usize = 1_000_000;
/// How a line across the page is drawn.
const LINE: &str = "* * *";
/// A line with nothing but this many signs is a break between scenes.
const MOST_SIGNS: usize = 12;
/// Elements that hold no text to read.
const LEFT_OUT: [&str; 25] = [
    "script", "style", "head", "title", "template", "iframe", "frame", "frameset", "object",
    "embed", "applet", "param", "video", "audio", "source", "track", "canvas", "input", "select",
    "textarea", "button", "noscript", "noembed", "noframes", "rp",
];

/// A place in a book: which file of it, and which paragraph of that.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub struct Spot {
    pub part: usize,
    pub block: usize,
}

/// The paragraphs of a note.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Note {
    #[serde(flatten)]
    pub at: Spot,
    pub count: usize,
}

fn is_off(it: &bool) -> bool {
    !it
}

/// `NovelSpan` in `ipc.md`: a piece of a paragraph that looks the same all through.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Span {
    pub text: String,
    #[serde(skip_serializing_if = "is_off")]
    pub italic: bool,
    #[serde(skip_serializing_if = "is_off")]
    pub bold: bool,
    #[serde(skip_serializing_if = "is_off")]
    pub caps: bool,
    #[serde(skip_serializing_if = "is_off")]
    pub dots: bool,
    #[serde(skip_serializing_if = "is_off")]
    pub strike: bool,
    #[serde(skip_serializing_if = "is_off")]
    pub sup: bool,
    #[serde(skip_serializing_if = "is_off")]
    pub sub: bool,
    /// How it is said, in small letters above it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ruby: Option<String>,
    /// A link to there.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to: Option<Spot>,
    /// It is the number of a note.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<Note>,
    /// A small picture between the letters.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picture: Option<usize>,
    /// Where it leads, as the book says it, until that is looked up.
    #[serde(skip)]
    pub(super) href: Option<Arc<str>>,
    /// The book says itself that it is the number of a note.
    #[serde(skip)]
    pub(super) numbers: bool,
    #[serde(skip)]
    pub(super) source: Option<String>,
}

impl Span {
    /// Whether text goes on in it.
    fn goes_on(&self, look: &Look, href: Option<&Arc<str>>) -> bool {
        self.ruby.is_none()
            && self.source.is_none()
            && self.href.as_ref() == href
            && (self.italic, self.bold, self.caps, self.dots)
                == (look.italic, look.bold, look.caps, look.dots)
            && (self.strike, self.sup, self.sub)
                == (
                    look.strike,
                    look.height == Height::Above,
                    look.height == Height::Below,
                )
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Cell {
    pub head: bool,
    pub spans: Vec<Span>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum What {
    Text {
        spans: Vec<Span>,
        #[serde(skip_serializing_if = "Option::is_none")]
        align: Option<&'static str>,
        /// How far it is set in, from 0 to 4.
        indent: u8,
        /// Its first line is not set in.
        flush: bool,
    },
    Head {
        level: u8,
        spans: Vec<Span>,
    },
    Item {
        spans: Vec<Span>,
        depth: u8,
        /// `None` for the second paragraph of one.
        mark: Option<String>,
    },
    Table {
        rows: Vec<Vec<Cell>>,
    },
    Picture {
        picture: usize,
        alt: String,
        width: Option<u32>,
        height: Option<u32>,
        #[serde(skip)]
        source: String,
    },
    /// Between two scenes: with a sign, or only space.
    Break {
        mark: String,
    },
    /// A note that lies between the paragraphs. It is shown when its number is clicked.
    Note {
        spans: Vec<Span>,
    },
}

/// `NovelBlock` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Block {
    #[serde(flatten)]
    pub what: What,
    /// How many letters it has. Spaces do not count, nor does a note.
    pub letters: usize,
}

impl Block {
    fn new(what: What) -> Self {
        let letters = match &what {
            What::Text { spans, .. } | What::Head { spans, .. } | What::Item { spans, .. } => {
                letters_of(spans)
            }
            What::Table { rows } => rows
                .iter()
                .flatten()
                .map(|cell| letters_of(&cell.spans))
                .sum(),
            What::Picture { .. } | What::Break { .. } | What::Note { .. } => 0,
        };
        Self { what, letters }
    }

    /// Every piece of text in it.
    pub fn spans_mut(&mut self) -> Vec<&mut Span> {
        match &mut self.what {
            What::Text { spans, .. }
            | What::Head { spans, .. }
            | What::Item { spans, .. }
            | What::Note { spans } => spans.iter_mut().collect(),
            What::Table { rows } => rows
                .iter_mut()
                .flatten()
                .flat_map(|cell| &mut cell.spans)
                .collect(),
            What::Picture { .. } | What::Break { .. } => Vec::new(),
        }
    }

    /// Its text, without what is above the letters.
    pub fn words(&self) -> String {
        match &self.what {
            What::Text { spans, .. }
            | What::Head { spans, .. }
            | What::Item { spans, .. }
            | What::Note { spans } => spans.iter().map(|span| span.text.as_str()).collect(),
            What::Table { rows } => {
                let cells = rows.iter().flatten().flat_map(|cell| &cell.spans);
                cells
                    .map(|span| span.text.as_str())
                    .collect::<Vec<_>>()
                    .join(" ")
            }
            What::Picture { alt, .. } => alt.clone(),
            What::Break { mark } => mark.clone(),
        }
    }
}

fn letters_of(spans: &[Span]) -> usize {
    let text = spans.iter().flat_map(|span| span.text.chars());
    text.filter(|c| !c.is_whitespace()).count()
}

/// How the text looks where the reading is.
#[derive(Debug, Clone, Copy)]
struct Look {
    italic: bool,
    bold: bool,
    caps: bool,
    dots: bool,
    strike: bool,
    height: Height,
    align: Align,
    left: f32,
    pre: bool,
    /// Of the heading it is in, or 0.
    level: u8,
    note: bool,
}

const PLAIN: Look = Look {
    italic: false,
    bold: false,
    caps: false,
    dots: false,
    strike: false,
    height: Height::Line,
    align: Align::Start,
    left: 0.0,
    pre: false,
    level: 0,
    note: false,
};

struct Frame {
    node: NodeId,
    block: bool,
    look: Look,
    href: Option<Arc<str>>,
    numbers: bool,
    /// Of the element, and the block it begins in.
    ids: Vec<String>,
    start: usize,
    list: bool,
    ruby: bool,
    reading: bool,
}

struct List {
    /// `None`: with dots.
    next: Option<i64>,
    unmarked: bool,
}

/// An `id` of the book: the block it begins in, and how many it has.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Anchor {
    pub id: String,
    pub block: usize,
    pub count: usize,
}

/// One file of a book.
#[derive(Debug, Default)]
pub struct Text {
    pub blocks: Vec<Block>,
    pub anchors: Vec<Anchor>,
}

/// What is known of a block before all of them are.
struct Raw {
    block: Block,
    /// Only for text.
    left: f32,
    note: bool,
}

struct Walk<'a> {
    styles: &'a [Arc<Styles>],
    raw: Vec<Raw>,
    spans: Vec<Span>,
    /// How the text looks that waits in `spans`.
    look: Look,
    /// Something was there that is only space: an empty line.
    blank: bool,
    frames: Vec<Frame>,
    lists: Vec<List>,
    mark: Option<String>,
    /// Where in `spans` the letters begin that the next reading belongs to.
    base: Option<usize>,
    reading: String,
    anchors: Vec<Anchor>,
    tables: u8,
}

/// Reads one file. `styles`: what its style sheets say, in their order.
pub fn read(html: &Html, styles: &[Arc<Styles>]) -> Text {
    let mut walk = Walk::new(styles, 0);
    walk.go(html, html.tree.root().id());
    walk.finish()
}

/// The style sheets a file asks for: the names of those that lie beside it, and the text of its own.
pub enum Sheet {
    Beside(String),
    Own(String),
}

pub fn sheets(html: &Html) -> Vec<Sheet> {
    let mut found = Vec::new();
    for node in html.tree.root().descendants() {
        let Node::Element(element) = node.value() else {
            continue;
        };
        match element.name() {
            "link" => {
                let rel = attr(element, "rel")
                    .unwrap_or_default()
                    .to_ascii_lowercase();
                if rel.split_whitespace().any(|one| one == "stylesheet")
                    && let Some(href) = attr(element, "href")
                {
                    found.push(Sheet::Beside(href.to_owned()));
                }
            }
            "style" => found.push(Sheet::Own(text_in(html, node.id()))),
            "body" => break,
            _ => {}
        }
    }
    found
}

/// All text below an element, on one line.
pub fn text_in(html: &Html, of: NodeId) -> String {
    let texts = html
        .tree
        .get(of)
        .into_iter()
        .flat_map(|node| node.descendants());
    texts
        .filter_map(|node| node.value().as_text().map(|text| text.to_string()))
        .collect::<Vec<_>>()
        .concat()
}

/// By its name alone: the parser has some with a space of names of their own.
pub fn attr<'a>(element: &'a Element, name: &str) -> Option<&'a str> {
    element
        .attrs()
        .find(|(own, _)| *own == name)
        .map(|(_, value)| value)
}

/// What the book calls an element: `epub:type` and `role`.
pub fn is_called(element: &Element, names: &[&str]) -> bool {
    ["epub:type", "role"].iter().any(|kind| {
        let said = attr(element, kind).unwrap_or_default().split_whitespace();
        said.map(|one| one.strip_prefix("doc-").unwrap_or(one))
            .any(|one| names.contains(&one))
    })
}

fn is_block(tag: &str) -> bool {
    const BLOCKS: [&str; 43] = [
        "html",
        "body",
        "p",
        "div",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "section",
        "article",
        "aside",
        "header",
        "footer",
        "main",
        "nav",
        "blockquote",
        "ul",
        "ol",
        "li",
        "dl",
        "dt",
        "dd",
        "figure",
        "figcaption",
        "table",
        "thead",
        "tbody",
        "tfoot",
        "tr",
        "td",
        "th",
        "caption",
        "pre",
        "address",
        "center",
        "form",
        "fieldset",
        "details",
        "summary",
        "hr",
        "hgroup",
    ];
    BLOCKS.contains(&tag)
}

impl<'a> Walk<'a> {
    fn new(styles: &'a [Arc<Styles>], tables: u8) -> Self {
        Self {
            styles,
            raw: Vec::new(),
            spans: Vec::new(),
            look: PLAIN,
            blank: false,
            frames: Vec::new(),
            lists: Vec::new(),
            mark: None,
            base: None,
            reading: String::new(),
            anchors: Vec::new(),
            tables,
        }
    }

    /// Goes through everything below `from`. Without calling itself: a book can be nested as deep as it likes.
    fn go(&mut self, html: &Html, from: NodeId) {
        let Some(root) = html.tree.get(from) else {
            return;
        };
        let mut skipped: Option<NodeId> = None;
        for edge in root.traverse() {
            match edge {
                Edge::Open(node) => {
                    if skipped.is_some() || node.id() == from {
                        continue;
                    }
                    match node.value() {
                        Node::Text(text) => self.say(text),
                        Node::Element(element) => {
                            let read = self.open(html, node.id(), element);
                            if !read {
                                skipped = Some(node.id());
                            }
                        }
                        _ => {}
                    }
                }
                Edge::Close(node) => match skipped {
                    Some(id) if id == node.id() => skipped = None,
                    Some(_) => {}
                    None => self.close(node.id()),
                },
            }
        }
        self.flush();
    }

    fn here(&self) -> Look {
        self.frames.last().map_or(PLAIN, |frame| frame.look)
    }

    /// False: nothing below it is read.
    fn open(&mut self, html: &Html, node: NodeId, element: &Element) -> bool {
        let tag = element.name();
        if LEFT_OUT.contains(&tag) || is_called(element, &["pagebreak"]) {
            return false;
        }
        let mut rule = Rule::default();
        for styles in self.styles {
            rule = rule.with(styles.about(tag, element.classes()));
        }
        if let Some(own) = attr(element, "style") {
            rule = rule.with(Rule::of(own));
        }
        let is_note =
            tag == "aside" && is_called(element, &["footnote", "endnote", "rearnote", "note"]);
        let hidden = rule.hidden == Some(true) || attr(element, "hidden").is_some();
        let outer = self.here();
        if hidden && !is_note || outer.note && is_called(element, &["backlink"]) {
            return false;
        }
        let block = is_block(tag);
        if block {
            self.flush();
        }
        match tag {
            "br" => self.line(),
            "hr" => self.push(What::Break { mark: LINE.into() }, PLAIN),
            "img" => self.picture(attr(element, "src"), attr(element, "alt")),
            "svg" => {
                let below = html
                    .tree
                    .get(node)
                    .into_iter()
                    .flat_map(|node| node.descendants());
                for one in below.filter_map(|node| node.value().as_element()) {
                    if one.name() == "image" {
                        self.picture(attr(one, "href"), None);
                    }
                }
                return false;
            }
            "table" if self.tables < MOST_TABLES && is_wide(html, node) => {
                self.table(html, node, element);
                return false;
            }
            "annotation" | "annotation-xml" => return false,
            "ul" | "ol" => self.lists.push(List {
                next: (tag == "ol").then(|| {
                    let start = attr(element, "start").and_then(|start| start.trim().parse().ok());
                    start.unwrap_or(1)
                }),
                unmarked: rule.unmarked == Some(true),
            }),
            "li" => {
                if let Some(list) = self.lists.last_mut() {
                    let said = attr(element, "value").and_then(|value| value.trim().parse().ok());
                    let number = said.or(list.next);
                    if list.next.is_some() {
                        list.next = number.and_then(|number| number.checked_add(1));
                    }
                    let mark = match number.filter(|_| list.next.is_some()) {
                        Some(number) => format!("{number}."),
                        None => "•".into(),
                    };
                    self.mark = (!list.unmarked && rule.unmarked != Some(true)).then_some(mark);
                }
            }
            "rt" | "rtc" => {}
            "ruby" => self.base = Some(self.spans.len()),
            _ => {}
        }
        let mut look = looks(outer, tag, rule);
        look.note |= is_note;
        let link = (tag == "a").then(|| attr(element, "href")).flatten();
        let above = self.frames.last();
        let ids = ["id", "name"]
            .iter()
            .filter(|kind| **kind == "id" || tag == "a");
        self.frames.push(Frame {
            node,
            block,
            look,
            href: match link {
                Some(link) => Some(Arc::from(link.trim())),
                None => above.and_then(|frame| frame.href.clone()),
            },
            numbers: link.is_some() && is_called(element, &["noteref"])
                || link.is_none() && above.is_some_and(|frame| frame.numbers),
            ids: ids
                .filter_map(|kind| attr(element, kind))
                .map(str::to_owned)
                .collect(),
            start: self.raw.len(),
            list: matches!(tag, "ul" | "ol"),
            ruby: tag == "ruby",
            reading: tag == "rt" || above.is_some_and(|frame| frame.reading),
        });
        true
    }

    fn close(&mut self, node: NodeId) {
        // What was left out has no frame.
        let Some(frame) = self.frames.pop_if(|frame| frame.node == node) else {
            return;
        };
        if frame.reading && !self.frames.last().is_some_and(|above| above.reading) {
            self.read_above();
        }
        if frame.ruby {
            self.base = None;
            self.reading.clear();
        }
        if frame.block {
            self.flush();
            // An empty line between two paragraphs is there for a reason.
            if self.blank && self.raw.len() == frame.start {
                self.push(
                    What::Break {
                        mark: String::new(),
                    },
                    PLAIN,
                );
            }
            self.blank = false;
        }
        if frame.list {
            self.lists.pop();
        }
        let end = self.raw.len() + usize::from(!self.spans.is_empty());
        for id in frame.ids {
            self.anchors.push(Anchor {
                id,
                block: frame.start,
                count: end.saturating_sub(frame.start).max(1),
            });
        }
    }

    /// Letters.
    fn say(&mut self, text: &str) {
        let (look, href, numbers, reading) = match self.frames.last() {
            Some(frame) => (frame.look, frame.href.clone(), frame.numbers, frame.reading),
            None => (PLAIN, None, false, false),
        };
        let reading = reading.then(|| std::mem::take(&mut self.reading));
        if let Some(mut said) = reading {
            said.extend(
                text.chars()
                    .filter(|c| !c.is_control() && !c.is_whitespace()),
            );
            self.reading = said;
            return;
        }
        if self.spans.is_empty() {
            self.look = look;
        }
        for c in text.chars() {
            let space = matches!(c, ' ' | '\n' | '\t' | '\r' | '\u{c}');
            let c = match c {
                '\n' if look.pre => '\n',
                _ if space => ' ',
                // Nothing to see, and nothing that turns the text around.
                '\u{FEFF}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}' => continue,
                c if c.is_control() => continue,
                c => c,
            };
            let last = self.spans.last().and_then(|span| match span.source {
                Some(_) => Some('.'),
                None => span.text.chars().next_back(),
            });
            if c == ' ' && !look.pre && last.is_none_or(|last| matches!(last, ' ' | '\n')) {
                continue;
            }
            self.blank |= last.is_none() && matches!(c, '\u{a0}' | '\u{3000}');
            // Letters with a reading above them stand alone.
            let alone = self.base == Some(self.spans.len());
            match self.spans.last_mut() {
                Some(span) if !alone && span.goes_on(&look, href.as_ref()) => {
                    span.text.push(c);
                }
                _ => self.spans.push(Span {
                    text: c.into(),
                    italic: look.italic,
                    bold: look.bold,
                    caps: look.caps,
                    dots: look.dots,
                    strike: look.strike,
                    sup: look.height == Height::Above,
                    sub: look.height == Height::Below,
                    href: href.clone(),
                    numbers,
                    ..Span::default()
                }),
            }
        }
    }

    /// The end of a reading: it stands above the letters since the last one.
    fn read_above(&mut self) {
        let said = std::mem::take(&mut self.reading);
        let Some(base) = self.base.filter(|_| !said.is_empty()) else {
            return;
        };
        if base < self.spans.len() {
            let mut letters = self.spans.split_off(base).into_iter();
            if let Some(mut first) = letters.next() {
                first.text.extend(letters.map(|span| span.text));
                first.text = first.text.trim().to_owned();
                first.ruby = Some(said);
                self.spans.push(first);
            }
            self.base = Some(self.spans.len());
        } else if let Some(ruby) = self.spans.last_mut().and_then(|span| span.ruby.as_mut()) {
            // All the letters first, and all the readings after them.
            ruby.push_str(&said);
        }
    }

    /// One break is a new line, two are a new paragraph.
    fn line(&mut self) {
        match self.spans.last_mut() {
            None => self.blank = true,
            Some(span) if span.text.ends_with('\n') => {
                self.flush();
                self.blank = true;
            }
            Some(span) if span.source.is_none() && span.ruby.is_none() => {
                let end = span.text.trim_end_matches(' ').len();
                span.text.truncate(end);
                span.text.push('\n');
            }
            Some(_) => self.spans.push(Span {
                text: "\n".into(),
                ..Span::default()
            }),
        }
    }

    fn picture(&mut self, source: Option<&str>, alt: Option<&str>) {
        let Some(source) = source.map(str::trim).filter(|source| !source.is_empty()) else {
            return;
        };
        if self.spans.is_empty() {
            self.look = self.here();
        }
        let href = self.frames.last().and_then(|frame| frame.href.clone());
        self.spans.push(Span {
            text: alt
                .unwrap_or_default()
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" "),
            href,
            source: Some(source.to_owned()),
            ..Span::default()
        });
    }

    fn push(&mut self, what: What, look: Look) {
        self.raw.push(Raw {
            block: Block::new(what),
            left: look.left,
            note: look.note,
        });
    }

    /// The end of a paragraph.
    fn flush(&mut self) {
        let mut spans = std::mem::take(&mut self.spans);
        // A reading cannot go on in the next one.
        self.base = self.base.map(|_| 0);
        trim(&mut spans);
        let look = self.look;
        let is_picture = |span: &Span| span.source.is_some();
        let is_empty = |span: &Span| !is_picture(span) && span.text.trim().is_empty();
        if spans.iter().all(is_empty) {
            return;
        }
        self.blank = false;
        if spans.iter().all(|span| is_picture(span) || is_empty(span)) {
            for span in spans.into_iter().filter(is_picture) {
                let what = What::Picture {
                    picture: 0,
                    alt: span.text,
                    width: None,
                    height: None,
                    source: span.source.unwrap_or_default(),
                };
                self.push(what, look);
            }
            return;
        }
        // What stands beside a small picture is what it looks like, not something to read twice.
        for span in spans.iter_mut().filter(|span| is_picture(span)) {
            span.text.clear();
        }
        if look.note {
            self.push(What::Note { spans }, look);
            return;
        }
        if look.level > 0 {
            for span in &mut spans {
                span.bold = false;
            }
            let level = look.level;
            self.push(What::Head { level, spans }, look);
            return;
        }
        if !self.lists.is_empty() {
            let depth = u8::try_from(self.lists.len()).unwrap_or(u8::MAX).min(6);
            let mark = self.mark.take();
            self.push(What::Item { spans, depth, mark }, look);
            return;
        }
        if let Some(mark) = sign(&spans) {
            self.push(What::Break { mark }, look);
            return;
        }
        // Japanese books set the first line in with a wide space, or begin with a bracket that needs none.
        let wide = '\u{3000}';
        let had = spans
            .first()
            .is_some_and(|span| span.text.starts_with(wide));
        if let Some(first) = spans.first_mut() {
            first.text = first.text.trim_start_matches(wide).to_owned();
        }
        let first = spans.iter().flat_map(|span| span.text.chars()).next();
        let what = What::Text {
            flush: !had
                && first
                    .is_some_and(|c| matches!(c, '「' | '『' | '（' | '《' | '〈' | '【' | '〝')),
            align: match look.align {
                Align::Start => None,
                Align::Center => Some("center"),
                Align::Right => Some("right"),
            },
            indent: 0,
            spans,
        };
        self.push(what, look);
    }

    fn table(&mut self, html: &Html, node: NodeId, element: &Element) {
        let start = self.raw.len();
        let mut rows: Vec<Vec<Cell>> = Vec::new();
        let mut ids: Vec<String> = attr(element, "id").map(str::to_owned).into_iter().collect();
        for one in own_cells(html, node) {
            match one {
                Part::Row => rows.push(Vec::new()),
                Part::Cell(cell, head) => {
                    let mut inner = Walk::new(self.styles, self.tables + 1);
                    inner.go(html, cell);
                    ids.extend(inner.anchors.drain(..).map(|anchor| anchor.id));
                    let mut spans: Vec<Span> = Vec::new();
                    for raw in inner.raw {
                        if !spans.is_empty() {
                            spans.push(Span {
                                text: "\n".into(),
                                ..Span::default()
                            });
                        }
                        spans.extend(match raw.block.what {
                            What::Text { spans, .. }
                            | What::Head { spans, .. }
                            | What::Item { spans, .. }
                            | What::Note { spans } => spans,
                            What::Table { rows } => rows
                                .into_iter()
                                .flatten()
                                .flat_map(|cell| cell.spans)
                                .collect(),
                            What::Picture { source, .. } => vec![Span {
                                source: Some(source),
                                ..Span::default()
                            }],
                            What::Break { .. } => Vec::new(),
                        });
                    }
                    if rows.is_empty() {
                        rows.push(Vec::new());
                    }
                    if let Some(row) = rows.last_mut() {
                        row.push(Cell { head, spans });
                    }
                }
            }
        }
        rows.retain(|row| row.iter().any(|cell| !cell.spans.is_empty()));
        if !rows.is_empty() {
            self.push(What::Table { rows }, PLAIN);
        }
        let anchors = ids.into_iter().map(|id| Anchor {
            id,
            block: start,
            count: 1,
        });
        self.anchors.extend(anchors);
    }

    /// What can only be said once all of it is there.
    fn finish(mut self) -> Text {
        // A note that nothing here leads to is text like any other.
        let mut wanted: HashSet<String> = HashSet::new();
        for raw in &mut self.raw {
            let hrefs = raw
                .block
                .spans_mut()
                .into_iter()
                .filter_map(|span| span.href.clone());
            wanted.extend(hrefs.filter_map(|href| Some(href.rsplit_once('#')?.1.to_owned())));
        }
        let mut led: HashSet<usize> = HashSet::new();
        for anchor in self
            .anchors
            .iter()
            .filter(|anchor| wanted.contains(&anchor.id))
        {
            led.extend(anchor.block..anchor.block + anchor.count);
        }
        for (at, raw) in self
            .raw
            .iter_mut()
            .enumerate()
            .filter(|(at, raw)| raw.note && !led.contains(at))
        {
            if let What::Note { spans } = &mut raw.block.what {
                let _ = at;
                let spans = std::mem::take(spans);
                raw.block = Block::new(What::Text {
                    spans,
                    align: None,
                    indent: 0,
                    flush: false,
                });
            }
        }

        // Some books have an empty line after every paragraph. There it says nothing.
        let is_space =
            |raw: &Raw| matches!(&raw.block.what, What::Break { mark } if mark.is_empty());
        let spaces = self.raw.iter().filter(|raw| is_space(raw)).count();
        let texts = self
            .raw
            .iter()
            .filter(|raw| matches!(raw.block.what, What::Text { .. }))
            .count();
        let too_many = spaces > 3 && spaces * 5 > texts * 2;
        let mut keep: Vec<bool> = Vec::with_capacity(self.raw.len());
        let mut before: Option<usize> = None;
        for (at, raw) in self.raw.iter().enumerate() {
            let space = is_space(raw);
            let beside = |at: Option<usize>| {
                at.is_none_or(|at| {
                    !matches!(
                        self.raw[at].block.what,
                        What::Text { .. } | What::Item { .. } | What::Table { .. }
                    )
                })
            };
            // At the edges, and beside what has its own space around it.
            let next = (at + 1..self.raw.len()).find(|&at| !is_space(&self.raw[at]));
            let stays = !space || !too_many && !beside(before) && !beside(next);
            keep.push(stays);
            if stays {
                before = Some(at);
            }
        }

        let lefts = self
            .raw
            .iter()
            .filter(|raw| matches!(raw.block.what, What::Text { .. }));
        let least = lefts.map(|raw| raw.left).fold(f32::INFINITY, f32::min);
        let mut places = Vec::with_capacity(self.raw.len() + 1);
        let mut blocks = Vec::with_capacity(self.raw.len());
        for (raw, stays) in self.raw.into_iter().zip(keep) {
            places.push(blocks.len());
            if !stays {
                continue;
            }
            let mut block = raw.block;
            if let What::Text { indent, .. } = &mut block.what {
                let more = raw.left - least;
                *indent = if more < 0.9 {
                    0
                } else {
                    (more / 2.0).ceil().clamp(1.0, 4.0) as u8
                };
            }
            blocks.push(block);
        }
        places.push(blocks.len());
        let last = blocks.len().saturating_sub(1);
        let anchors = self.anchors.into_iter().map(|anchor| {
            let start = places[anchor.block.min(places.len() - 1)];
            let end = places[(anchor.block + anchor.count).min(places.len() - 1)];
            Anchor {
                id: anchor.id,
                block: start.min(last),
                count: end.saturating_sub(start).max(1),
            }
        });
        Text {
            anchors: anchors.collect(),
            blocks,
        }
    }
}

fn looks(outer: Look, tag: &str, rule: Rule) -> Look {
    let mut look = outer;
    match tag {
        "i" | "em" | "cite" | "dfn" | "var" => look.italic = true,
        "b" | "strong" | "dt" => look.bold = true,
        "s" | "strike" | "del" => look.strike = true,
        "sup" => look.height = Height::Above,
        "sub" => look.height = Height::Below,
        "center" => look.align = Align::Center,
        "pre" => look.pre = true,
        "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
            look.level = tag.as_bytes()[1] - b'0';
        }
        _ => {}
    }
    // One around everything is the edge of the page, and lists have their own.
    let set_in = match tag {
        "blockquote" | "dd" => rule.left.or(Some(2.0)),
        "html" | "body" | "ul" | "ol" | "li" => None,
        _ => rule.left,
    };
    Look {
        italic: rule.italic.unwrap_or(look.italic),
        bold: rule.bold.unwrap_or(look.bold),
        caps: rule.caps.unwrap_or(look.caps),
        dots: rule.dots.unwrap_or(look.dots),
        strike: rule.strike.unwrap_or(look.strike),
        height: rule.height.unwrap_or(look.height),
        align: rule.align.unwrap_or(look.align),
        left: look.left + set_in.unwrap_or(0.0),
        pre: rule.pre.unwrap_or(look.pre),
        level: look.level,
        note: look.note,
    }
}

/// Takes the space off both ends.
fn trim(spans: &mut Vec<Span>) {
    let is_edge = |c: char| matches!(c, ' ' | '\n' | '\u{a0}');
    while let Some(first) = spans.first_mut().filter(|span| span.source.is_none()) {
        first.text = first.text.trim_start_matches(is_edge).to_owned();
        if !first.text.is_empty() {
            break;
        }
        spans.remove(0);
    }
    while let Some(last) = spans.last_mut().filter(|span| span.source.is_none()) {
        let end = last.text.trim_end_matches(is_edge).len();
        last.text.truncate(end);
        if end > 0 {
            break;
        }
        spans.pop();
    }
}

/// The signs between two scenes, when a line has nothing else.
fn sign(spans: &[Span]) -> Option<String> {
    const SIGNS: &str = "*＊✱✲✳✻✼※◇◆◊○●◎□■△▲▽▼☆★♦♢♠♣♥♡•·~～〜—–―─━_=#§⁂❖✦✧✽❀❧☙†‡";
    let text: String = spans.iter().map(|span| span.text.as_str()).collect();
    let signs: Vec<char> = text.chars().filter(|c| !c.is_whitespace()).collect();
    let plain = spans
        .iter()
        .all(|span| span.source.is_none() && span.ruby.is_none() && span.href.is_none());
    let fits = plain
        && (1..=MOST_SIGNS).contains(&signs.len())
        && signs.iter().all(|c| SIGNS.contains(*c));
    // Two dashes are someone who says nothing.
    let silent = signs.len() < 3 && signs.iter().all(|c| "—–―─━".contains(*c));
    (fits && !silent).then(|| text.split_whitespace().collect::<Vec<_>>().join(" "))
}

enum Part {
    Row,
    Cell(NodeId, bool),
}

/// The rows and cells of a table, without those of the tables in it.
fn own_cells(html: &Html, table: NodeId) -> Vec<Part> {
    let mut parts = Vec::new();
    let mut inside: Option<NodeId> = None;
    let Some(root) = html.tree.get(table) else {
        return parts;
    };
    for edge in root.traverse() {
        match edge {
            Edge::Open(node) if inside.is_none() && node.id() != table => {
                match node.value().as_element().map(Element::name) {
                    Some("tr") => parts.push(Part::Row),
                    Some(tag @ ("td" | "th")) => {
                        parts.push(Part::Cell(node.id(), tag == "th"));
                        inside = Some(node.id());
                    }
                    Some("table") => inside = Some(node.id()),
                    _ => {}
                }
            }
            Edge::Close(node) if inside == Some(node.id()) => inside = None,
            _ => {}
        }
    }
    parts
}

/// One with a single column is only there to put something in its place.
fn is_wide(html: &Html, table: NodeId) -> bool {
    let mut cells = 0;
    own_cells(html, table).iter().any(|part| {
        cells = match part {
            Part::Row => 0,
            Part::Cell(..) => cells + 1,
        };
        cells > 1
    })
}

/// By how a book marks notes when it does not say so: `1`, `[2]`, `(*)`, `※3`.
pub fn is_number(text: &str) -> bool {
    let text = text.trim();
    let bare = text.trim_matches(|c: char| "[]()（）【】〔〕*＊†‡※注.".contains(c));
    let short = (1..=6).contains(&text.chars().count());
    short && bare.chars().all(|c| c.is_ascii_digit()) && bare.len() <= 3
}

/// XHTML as HTML reads it. There `<p/>` and `<a id="x"/>` would stay open, and everything after them would be inside. Every tag that is opened
/// is closed again, and none lies too deep: the parser takes as long as they are deep for each of them. `None` when there are too many.
pub fn as_html(xml: &str) -> Option<String> {
    const VOID: [&str; 14] = [
        "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param",
        "source", "track", "wbr",
    ];
    let mut out = String::with_capacity(xml.len() + xml.len() / 16);
    let mut open: Vec<&str> = Vec::new();
    // Those that lie too deep. They are left out, and their ends too.
    let mut deeper = 0_usize;
    let mut tags = 0;
    let mut rest = xml;
    while let Some(start) = rest.find('<') {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        let whole = |end: Option<usize>, more: usize| end.map_or(rest.len(), |end| end + more);
        if rest.starts_with("<!--") {
            // Left out: `--` inside of one is read in two ways.
            rest = &rest[whole(rest.find("-->"), 3)..];
            continue;
        }
        if let Some(text) = rest.strip_prefix("<![CDATA[") {
            let end = text.find("]]>").unwrap_or(text.len());
            out.push_str(&text[..end].replace('&', "&amp;").replace('<', "&lt;"));
            rest = text.get(end + 3..).unwrap_or_default();
            continue;
        }
        if rest.starts_with("<?") {
            rest = &rest[whole(rest.find("?>"), 2)..];
            continue;
        }
        if rest.starts_with("<!") {
            rest = &rest[whole(rest.find('>'), 1)..];
            continue;
        }
        if !rest[1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/') {
            out.push_str("&lt;");
            rest = &rest[1..];
            continue;
        }
        tags += 1;
        if tags > MOST_TAGS {
            return None;
        }
        let (tag, after) = rest.split_at(whole(end_of_tag(rest), 1));
        rest = after;
        let ends = tag.starts_with("</");
        let name = tag[1 + usize::from(ends)..]
            .split(|c: char| c.is_whitespace() || matches!(c, '/' | '>'));
        let name = name.into_iter().next().unwrap_or_default();
        let is = |other: &str| name.eq_ignore_ascii_case(other);
        if VOID.iter().any(|one| is(one)) {
            // `</br>` would be one more.
            if !ends {
                out.push_str(tag);
            }
            continue;
        }
        if ends {
            if deeper > 0 {
                deeper -= 1;
            } else if let Some(at) = open.iter().rposition(|one| is(one)) {
                close_until(&mut out, &mut open, at);
            }
            continue;
        }
        // A paragraph that was never closed ends where the next one begins.
        let before = match () {
            () if is("li") => open.iter().rposition(|one| {
                ["li", "ul", "ol"]
                    .iter()
                    .any(|tag| one.eq_ignore_ascii_case(tag))
            }),
            () if is("p") => open.iter().rposition(|one| one.eq_ignore_ascii_case("p")),
            () => None,
        };
        if deeper == 0
            && let Some(at) = before.filter(|at| is(open[*at]))
        {
            close_until(&mut out, &mut open, at);
        }
        if let Some(alone) = tag.strip_suffix("/>") {
            out.push_str(alone);
            out.push_str("></");
            out.push_str(name);
            out.push('>');
        } else if deeper > 0 || open.len() >= MOST_DEEP {
            deeper += 1;
        } else {
            out.push_str(tag);
            open.push(name);
        }
    }
    out.push_str(rest);
    close_until(&mut out, &mut open, 0);
    Some(out)
}

fn close_until(out: &mut String, open: &mut Vec<&str>, at: usize) {
    for name in open.drain(at..).rev() {
        out.push_str("</");
        out.push_str(name);
        out.push('>');
    }
}

/// A `>` in quotes does not end it.
fn end_of_tag(tag: &str) -> Option<usize> {
    let mut quote = None;
    for (at, byte) in tag.bytes().enumerate() {
        match (quote, byte) {
            (None, b'>') => return Some(at),
            (None, b'"' | b'\'') => quote = Some(byte),
            (Some(open), _) if open == byte => quote = None,
            _ => {}
        }
    }
    // One that is never closed: up to the first end there is.
    tag.find('>')
}
