//! A light novel: an EPUB with text (`docs/reference/novel.md`). Here is what is in it and in which order. Its text is in `text`, and what its own
//! style means in `style`. Nothing is unpacked to the disk, and nothing of the book is ever run or loaded.

use std::collections::{HashMap, HashSet};
use std::io::{Read, Seek};
use std::sync::Arc;

use scraper::Html;
use serde::Serialize;
use zip::ZipArchive;

use self::style::Styles;
use self::text::{
    Block, Sheet, Span, Spot, Text, What, as_html, attr, is_called, is_number, sheets, text_in,
};
use super::book::{Trouble, inside, text_of};
use crate::percent;

mod style;
pub mod text;

/// Counted as it comes out: what an archive says about its size can be a lie.
const MOST_PART: u64 = 32 * 1024 * 1024;
const MOST_TEXT: u64 = 200 * 1024 * 1024;
const MOST_SHEET: u64 = 2 * 1024 * 1024;
const MOST_FILES: usize = 5000;
const MOST_CONTENTS: usize = 5000;
const MOST_TITLE: usize = 300;
/// A page of a manga has fewer letters than this, if any.
const PAGE_LETTERS: usize = 20;
/// So many say that it is no manga, without reading all of it.
const SURELY: usize = 5000;
/// What follows the last chapter and is longer than this still belongs to it.
const STILL_TEXT: usize = 1500;
/// Fonts that only open in their own book. That is no protection of the text.
const SCRAMBLED: [&str; 2] = [
    "http://www.idpf.org/2008/embedding",
    "http://ns.adobe.com/pdf/enc#RC",
];

/// `NovelChapter` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Chapter {
    pub title: String,
    #[serde(flatten)]
    pub at: Spot,
    pub depth: u8,
    /// How many letters of the book come before it.
    pub from: usize,
}

/// One file of the book that has text or pictures in it, in the order of the book.
#[derive(Debug)]
struct Part {
    /// Which file of the archive.
    at: usize,
    name: String,
    /// How many letters each of its blocks has.
    blocks: Vec<u32>,
    letters: usize,
}

/// What an EPUB is, once all of it was looked at.
#[derive(Debug, Default)]
pub struct Novel {
    parts: Vec<Part>,
    pub contents: Vec<Chapter>,
    pub end: Spot,
    /// Up to `end`.
    pub letters: usize,
    /// Where each `id` of a file leads: the block, and how many it has.
    anchors: Vec<HashMap<String, (usize, usize)>>,
    files: Files,
    by_name: HashMap<String, usize>,
    /// The pictures the text shows, as files of the archive, each once.
    pub pictures: Vec<usize>,
}

/// What [`read`] finds.
#[derive(Debug)]
pub struct Found {
    pub novel: Novel,
    /// There is nothing to read in it but its pictures.
    pub only_pictures: bool,
    /// It says that it is read from right to left.
    pub rtl: bool,
}

/// The files of the archive by their names.
#[derive(Debug, Default)]
struct Files {
    exact: HashMap<String, usize>,
    /// Some books mix up small and capital letters.
    loose: HashMap<String, usize>,
}

impl Files {
    fn of<R: Read + Seek>(archive: &ZipArchive<R>) -> Self {
        let mut files = Self::default();
        for at in 0..archive.len() {
            if let Some(Ok(name)) = archive.name_for_index(at)
                && let Some(name) = below("", &name.replace('\\', "/"))
            {
                files.loose.entry(name.to_lowercase()).or_insert(at);
                files.exact.insert(name, at);
            }
        }
        files
    }

    fn get(&self, name: &str) -> Option<usize> {
        let exact = self.exact.get(name).copied();
        exact.or_else(|| self.loose.get(&name.to_lowercase()).copied())
    }
}

/// `href` as it stands in the file `from`. `None` when it leads out of the book.
fn below(from: &str, href: &str) -> Option<String> {
    let is_address = href.split_once(':').is_some_and(|(scheme, _)| {
        !scheme.is_empty()
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
    });
    if href.is_empty() || is_address || href.starts_with("//") {
        return None;
    }
    let mut parts: Vec<&str> = match (href.starts_with('/'), from.rsplit_once('/')) {
        (false, Some((folder, _))) => folder.split('/').collect(),
        _ => Vec::new(),
    };
    for part in href.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

/// The file a link leads to, and the place in it.
fn led(from: &str, href: &str) -> Option<(String, Option<String>)> {
    let (path, id) = match href.split_once('#') {
        Some((path, id)) => (path, Some(percent::decode(id)).filter(|id| !id.is_empty())),
        None => (href, None),
    };
    let path = path.split('?').next().unwrap_or_default();
    let name = match path {
        "" => from.to_owned(),
        path => below(from, &percent::decode(path))?,
    };
    Some((name, id))
}

/// Without what stands before a colon: `opf:item` is `item`.
fn bare(tag: &str) -> &str {
    tag.rsplit(':').next().unwrap_or(tag)
}

fn parsed(bytes: &[u8]) -> Result<Html, Trouble> {
    let text = text_of(bytes).unwrap_or_default();
    Ok(Html::parse_document(
        &as_html(&text).ok_or(Trouble::Broken)?,
    ))
}

fn whole<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    at: usize,
    most: u64,
) -> Result<Vec<u8>, Trouble> {
    let bytes = inside(archive, at, most + 1)?;
    if bytes.len() as u64 > most {
        return Err(Trouble::Broken);
    }
    Ok(bytes)
}

/// Whether the text itself is locked. One that cannot be read says so too: Enten does not try its luck.
fn is_protected(html: &Html) -> bool {
    let (mut is_list, mut locked, mut scrambled) = (false, 0, 0);
    for element in html
        .tree
        .root()
        .descendants()
        .filter_map(|node| node.value().as_element())
    {
        match bare(element.name()) {
            "encryption" => is_list = true,
            "encrypteddata" => locked += 1,
            "encryptionmethod"
                if attr(element, "algorithm").is_some_and(|one| SCRAMBLED.contains(&one)) =>
            {
                scrambled += 1
            }
            _ => {}
        }
    }
    !is_list || locked > scrambled
}

/// The package file: what is in the book, and in which order.
#[derive(Debug, Default)]
struct Package {
    name: String,
    /// The files with text.
    spine: Vec<String>,
    nav: Option<String>,
    ncx: Option<String>,
    rtl: bool,
    /// Each file is a page that is drawn to the last dot.
    fixed: bool,
}

fn package<R: Read + Seek>(archive: &mut ZipArchive<R>, files: &Files) -> Result<Package, Trouble> {
    if let Some(at) = files.get("META-INF/encryption.xml")
        && is_protected(&parsed(&whole(archive, at, MOST_SHEET)?)?)
    {
        return Err(Trouble::Protected);
    }
    let container = files.get("META-INF/container.xml").ok_or(Trouble::Broken)?;
    let container = parsed(&whole(archive, container, MOST_SHEET)?)?;
    let mut roots = container.tree.root().descendants().filter_map(|node| {
        let element = node.value().as_element()?;
        (bare(element.name()) == "rootfile")
            .then(|| attr(element, "full-path"))
            .flatten()
    });
    let name = roots
        .next()
        .and_then(|path| below("", &percent::decode(path)))
        .ok_or(Trouble::Broken)?;
    let at = files.get(&name).ok_or(Trouble::Broken)?;
    let html = parsed(&whole(archive, at, MOST_PART)?)?;

    struct Item {
        name: Option<String>,
        kind: String,
        nav: bool,
    }
    let mut items: HashMap<String, Item> = HashMap::new();
    let mut order: Vec<String> = Vec::new();
    let mut toc: Option<String> = None;
    let mut package = Package::default();
    for node in html.tree.root().descendants() {
        let Some(element) = node.value().as_element() else {
            continue;
        };
        let said = |name: &str| attr(element, name).unwrap_or_default();
        match bare(element.name()) {
            "item" => {
                items.insert(
                    said("id").to_owned(),
                    Item {
                        name: led(&name, said("href")).map(|(name, _)| name),
                        kind: said("media-type").to_ascii_lowercase(),
                        nav: said("properties")
                            .split_whitespace()
                            .any(|one| one == "nav"),
                    },
                );
            }
            "itemref" => order.push(said("idref").to_owned()),
            "spine" => {
                toc = attr(element, "toc").map(str::to_owned);
                package.rtl = said("page-progression-direction").eq_ignore_ascii_case("rtl");
            }
            "meta" => {
                // `meta` holds nothing in HTML, so what it says comes after it.
                let after = || {
                    node.next_sibling().and_then(|next| {
                        next.value()
                            .as_text()
                            .map(|text| text.trim() == "pre-paginated")
                    })
                };
                package.fixed |= said("property") == "rendition:layout" && after() == Some(true);
                package.fixed |= said("name") == "fixed-layout" && said("content") == "true";
            }
            _ => {}
        }
    }
    let of = |id: &String| items.get(id).and_then(|item| item.name.clone());
    package.nav = items
        .values()
        .find(|item| item.nav)
        .and_then(|item| item.name.clone());
    let ncx = items
        .values()
        .find(|item| item.kind == "application/x-dtbncx+xml");
    package.ncx = toc
        .as_ref()
        .and_then(of)
        .or_else(|| ncx.and_then(|item| item.name.clone()));
    package.spine = order.iter().filter_map(of).collect();
    package.name = name;
    Ok(package)
}

/// The list of chapters: the title, where it leads, and how deep it lies.
type Entry = (String, String, u8);

fn line_of(text: &str) -> String {
    let words = text.split_whitespace().collect::<Vec<_>>().join(" ");
    words
        .chars()
        .filter(|c| !c.is_control())
        .take(MOST_TITLE)
        .collect()
}

/// EPUB 3: a list of links in a file of its own.
fn from_nav(html: &Html) -> Vec<Entry> {
    let navs = || {
        html.tree.root().descendants().filter(|node| {
            node.value()
                .as_element()
                .is_some_and(|element| element.name() == "nav")
        })
    };
    let said = navs().find(|nav| {
        nav.value()
            .as_element()
            .is_some_and(|element| is_called(element, &["toc"]))
    });
    let Some(nav) = said.or_else(|| navs().next()) else {
        return Vec::new();
    };
    let mut entries = Vec::new();
    for node in nav.descendants() {
        let Some(element) = node
            .value()
            .as_element()
            .filter(|element| element.name() == "a")
        else {
            continue;
        };
        let above = node.ancestors().take_while(|above| above.id() != nav.id());
        let lists = above.filter(|above| {
            above
                .value()
                .as_element()
                .is_some_and(|one| one.name() == "ol")
        });
        let depth = lists.count().saturating_sub(1).min(8) as u8;
        if let Some(href) = attr(element, "href") {
            entries.push((line_of(&text_in(html, node.id())), href.to_owned(), depth));
        }
        if entries.len() >= MOST_CONTENTS {
            break;
        }
    }
    entries
}

/// EPUB 2: `toc.ncx`.
fn from_ncx(html: &Html) -> Vec<Entry> {
    let mut entries = Vec::new();
    for node in html.tree.root().descendants() {
        let is = |tag: &str| {
            node.value()
                .as_element()
                .is_some_and(|element| bare(element.name()) == tag)
        };
        if !is("navpoint") {
            continue;
        }
        let child = |tag: &str| {
            node.children().find(|child| {
                child
                    .value()
                    .as_element()
                    .is_some_and(|element| bare(element.name()) == tag)
            })
        };
        let source =
            child("content").and_then(|content| attr(content.value().as_element()?, "src"));
        let above = node.ancestors().filter(|above| {
            above
                .value()
                .as_element()
                .is_some_and(|element| bare(element.name()) == "navpoint")
        });
        if let (Some(label), Some(source)) = (child("navlabel"), source) {
            let depth = above.count().min(8) as u8;
            entries.push((
                line_of(&text_in(html, label.id())),
                source.to_owned(),
                depth,
            ));
        }
        if entries.len() >= MOST_CONTENTS {
            break;
        }
    }
    entries
}

/// What stands at the back of a book and is no part of its story.
fn is_back(title: &str) -> bool {
    const BACK: [&str; 21] = [
        "copyright",
        "colophon",
        "newsletter",
        "about the author",
        "about the publisher",
        "about the illustrator",
        "also by",
        "other titles",
        "other series",
        "advert",
        "back cover",
        "credits",
        "imprint",
        "créditos",
        "derechos",
        "sobre el autor",
        "contraportada",
        "奥付",
        "広告",
        "既刊",
        "裏表紙",
    ];
    /// Notes are read beside their numbers. Only the whole title says so: *Notes from the Capital* is a chapter.
    const NOTES: [&str; 6] = ["notes", "endnotes", "footnotes", "notas", "注", "注釈"];
    let title = title.trim().to_lowercase();
    NOTES.contains(&title.as_str()) || BACK.iter().any(|one| title.contains(one))
}

/// Reads the style sheets of the book, each once.
#[derive(Default)]
struct Sheets(HashMap<String, Arc<Styles>>);

impl Sheets {
    fn of<R: Read + Seek>(
        &mut self,
        archive: &mut ZipArchive<R>,
        files: &Files,
        part: &str,
        html: &Html,
    ) -> Vec<Arc<Styles>> {
        let mut found = Vec::new();
        for sheet in sheets(html) {
            let href = match sheet {
                Sheet::Own(css) => {
                    found.push(Arc::new(Styles::of(&css)));
                    continue;
                }
                Sheet::Beside(href) => href,
            };
            let Some((name, _)) = led(part, &href) else {
                continue;
            };
            let mut read = || {
                let bytes = whole(archive, files.get(&name)?, MOST_SHEET).ok()?;
                Some(Styles::of(&text_of(&bytes)?))
            };
            let styles = match self.0.get(&name) {
                Some(styles) => Arc::clone(styles),
                None => Arc::new(read().unwrap_or_default()),
            };
            self.0.insert(name, Arc::clone(&styles));
            found.push(styles);
        }
        found
    }
}

/// The pictures of a text, as the book names them.
fn sources(text: &mut Text) -> Vec<String> {
    let mut found = Vec::new();
    for block in &mut text.blocks {
        if let What::Picture { source, .. } = &block.what {
            found.push(source.clone());
        }
        found.extend(
            block
                .spans_mut()
                .into_iter()
                .filter_map(|span| span.source.clone()),
        );
    }
    found
}

/// Looks at all of a book. `surely`: only to know whether it is one with text, so it stops once that is clear.
pub fn read<R: Read + Seek>(archive: &mut ZipArchive<R>, surely: bool) -> Result<Found, Trouble> {
    if archive.len() > MOST_FILES {
        return Err(Trouble::Broken);
    }
    let files = Files::of(archive);
    let package = package(archive, &files)?;
    let mut sheets = Sheets::default();
    let mut novel = Novel::default();
    let mut seen: HashSet<usize> = HashSet::new();
    let mut shown: HashSet<usize> = HashSet::new();
    let (mut bytes_read, mut letters, mut with_picture) = (0, 0, 0);
    for name in &package.spine {
        let Some(at) = files.get(name).filter(|at| seen.insert(*at)) else {
            continue;
        };
        let bytes = whole(archive, at, MOST_PART)?;
        bytes_read += bytes.len() as u64;
        if bytes_read > MOST_TEXT {
            return Err(Trouble::Broken);
        }
        // Some manga have the pictures themselves in the order, without a page around them.
        if super::book::is_picture(&bytes) {
            with_picture += 1;
            if shown.insert(at) {
                novel.pictures.push(at);
            }
            continue;
        }
        let html = parsed(&bytes)?;
        let styles = sheets.of(archive, &files, name, &html);
        let mut text = text::read(&html, &styles);
        let mut has = false;
        for source in sources(&mut text) {
            let picture = led(name, &source).and_then(|(name, _)| files.get(&name));
            has |= picture.is_some();
            if let Some(picture) = picture.filter(|picture| shown.insert(*picture)) {
                novel.pictures.push(picture);
            }
        }
        with_picture += usize::from(has);
        let blocks: Vec<u32> = text
            .blocks
            .iter()
            .map(|block| block.letters as u32)
            .collect();
        let part = Part {
            at,
            name: name.clone(),
            letters: text.blocks.iter().map(|block| block.letters).sum(),
            blocks,
        };
        letters += part.letters;
        novel.by_name.insert(name.clone(), novel.parts.len());
        let mut anchors = HashMap::with_capacity(text.anchors.len());
        for anchor in text.anchors {
            anchors
                .entry(anchor.id)
                .or_insert((anchor.block, anchor.count));
        }
        novel.anchors.push(anchors);
        novel.parts.push(part);
        if surely
            && !package.fixed
            && letters >= SURELY
            && letters > 2 * PAGE_LETTERS * novel.pictures.len()
        {
            break;
        }
    }
    if letters == 0 && novel.pictures.is_empty() {
        return Err(Trouble::NoText);
    }
    let pages = with_picture > 0 && letters < PAGE_LETTERS * with_picture
        // Letters that lie over a drawn page are there to be searched, not to be read alone.
        || package.fixed && with_picture * 10 >= novel.parts.len().max(1) * 9;
    novel.files = files;
    if !surely && !pages {
        novel.list(archive, &package);
    }
    Ok(Found {
        novel,
        only_pictures: pages,
        rtl: package.rtl,
    })
}

impl Novel {
    /// Its chapters, and where the last of them ends.
    fn list<R: Read + Seek>(&mut self, archive: &mut ZipArchive<R>, package: &Package) {
        let mut read = |name: &Option<String>, entries: fn(&Html) -> Vec<Entry>| {
            let name = name.as_ref()?;
            let bytes = whole(archive, self.files.get(name)?, MOST_PART).ok()?;
            let found: Vec<Chapter> = entries(&parsed(&bytes).ok()?)
                .into_iter()
                .filter_map(|(title, href, depth)| {
                    let at = self.place_of(&led(name, &href)?)?.0;
                    Some(Chapter {
                        title,
                        at,
                        depth,
                        from: self.before(at),
                    })
                })
                .filter(|chapter| !chapter.title.is_empty())
                .collect();
            (!found.is_empty()).then_some(found)
        };
        let found = read(&package.nav, from_nav).or_else(|| read(&package.ncx, from_ncx));
        self.contents = found.unwrap_or_default();

        let last = self
            .contents
            .iter()
            .rev()
            .find(|chapter| !is_back(&chapter.title))
            .map(|chapter| chapter.at);
        self.end = match last {
            Some(last) => self.end_of(last),
            None => self.end_of_part(self.parts.len().saturating_sub(1)),
        };
        self.letters = self.before(self.end) + self.letters_at(self.end);
    }

    fn end_of(&self, last: Spot) -> Spot {
        // What the contents have after it is the back of the book.
        let next = self
            .contents
            .iter()
            .map(|chapter| chapter.at)
            .filter(|at| *at > last)
            .min();
        if let Some(next) = next.filter(|next| next.part == last.part) {
            return Spot {
                block: next.block.saturating_sub(1),
                ..next
            };
        }
        let until = next.map_or(self.parts.len(), |next| next.part);
        // A long chapter often lies in several files.
        let more = (last.part + 1..until).rfind(|part| self.parts[*part].letters >= STILL_TEXT);
        self.end_of_part(more.unwrap_or(last.part))
    }

    fn end_of_part(&self, part: usize) -> Spot {
        let blocks = self.parts.get(part).map_or(0, |part| part.blocks.len());
        Spot {
            part,
            block: blocks.saturating_sub(1),
        }
    }

    pub fn letters_of_parts(&self) -> impl Iterator<Item = usize> {
        self.parts.iter().map(|part| part.letters)
    }

    fn letters_at(&self, at: Spot) -> usize {
        let part = self.parts.get(at.part);
        part.and_then(|part| part.blocks.get(at.block))
            .map_or(0, |letters| *letters as usize)
    }

    pub fn has(&self, at: Spot) -> bool {
        self.parts
            .get(at.part)
            .is_some_and(|part| at.block < part.blocks.len().max(1))
    }

    /// How many letters come before a place.
    fn before(&self, at: Spot) -> usize {
        let parts: usize = self
            .parts
            .iter()
            .take(at.part)
            .map(|part| part.letters)
            .sum();
        let own = self
            .parts
            .get(at.part)
            .into_iter()
            .flat_map(|part| part.blocks.iter().take(at.block));
        parts + own.map(|letters| *letters as usize).sum::<usize>()
    }

    /// How much of it lies before a place, from 0 to 1.
    pub fn fraction(&self, at: Spot) -> f64 {
        (self.before(at) as f64 / self.letters.max(1) as f64).clamp(0.0, 1.0)
    }

    /// The place at which that much of it was read.
    pub fn at_fraction(&self, fraction: f64) -> Spot {
        let wanted = (fraction.clamp(0.0, 1.0) * self.letters as f64).round() as usize;
        let mut before = 0;
        for (at, part) in self.parts.iter().enumerate() {
            if before + part.letters <= wanted {
                before += part.letters;
                continue;
            }
            for (block, letters) in part.blocks.iter().enumerate() {
                before += *letters as usize;
                if before > wanted {
                    return Spot { part: at, block };
                }
            }
        }
        self.end
    }

    /// Where a link of the book leads, and how many blocks are there.
    fn place_of(&self, (name, id): &(String, Option<String>)) -> Option<(Spot, usize)> {
        let part = self.by_name.get(name).copied().or_else(|| {
            // Again with small and capital letters mixed up.
            let at = self.files.get(name)?;
            self.parts.iter().position(|part| part.at == at)
        })?;
        let found = id
            .as_ref()
            .and_then(|id| self.anchors.get(part)?.get(id))
            .copied();
        let (block, count) = found.unwrap_or((0, 1));
        // An `id` that is nowhere is still a link into that file.
        Some((Spot { part, block }, count))
    }

    /// The text of one file. `sizes`: of the pictures, in the order of `pictures`.
    pub fn part<R: Read + Seek>(
        &self,
        archive: &mut ZipArchive<R>,
        part: usize,
        sizes: &[Option<(u32, u32)>],
    ) -> Result<Vec<Block>, Trouble> {
        let Some(own) = self.parts.get(part) else {
            return Err(Trouble::Gone);
        };
        let html = parsed(&whole(archive, own.at, MOST_PART)?)?;
        let styles = Sheets::default().of(archive, &self.files, &own.name, &html);
        let mut blocks = text::read(&html, &styles).blocks;
        let picture = |source: &str| {
            let at = self.files.get(&led(&own.name, source)?.0)?;
            self.pictures.iter().position(|picture| *picture == at)
        };
        for (at, block) in blocks.iter_mut().enumerate() {
            let mut lost = None;
            if let What::Picture {
                picture: number,
                width,
                height,
                source,
                alt,
            } = &mut block.what
            {
                match picture(source) {
                    Some(found) => {
                        *number = found;
                        let size = sizes.get(found).copied().flatten();
                        (*width, *height) = (size.map(|size| size.0), size.map(|size| size.1));
                    }
                    None => lost = Some(std::mem::take(alt)),
                }
            }
            if let Some(alt) = lost {
                // The place stays, so that the others keep theirs.
                block.what = What::Text {
                    spans: vec![Span {
                        text: alt,
                        ..Span::default()
                    }],
                    align: Some("center"),
                    indent: 0,
                    flush: true,
                };
            }
            let mut first = true;
            for span in block.spans_mut() {
                if let Some(source) = span.source.take() {
                    span.picture = picture(&source);
                }
                if let Some(href) = span.href.take()
                    && let Some((to, count)) =
                        led(&own.name, &href).and_then(|led| self.place_of(&led))
                {
                    // At the front of a paragraph stands the number of the note itself, and leads back.
                    let is_note =
                        span.numbers || !first && href.contains('#') && is_number(&span.text);
                    match is_note && to != (Spot { part, block: at }) {
                        true => {
                            span.note = Some(text::Note {
                                at: to,
                                count: count.min(50),
                            })
                        }
                        false => span.to = Some(to),
                    }
                }
                first &= span.text.trim().is_empty();
            }
        }
        // A title that the book only sets in large letters is a heading too.
        for chapter in self
            .contents
            .iter()
            .filter(|chapter| chapter.at.part == part)
        {
            if let Some(block) = blocks.get_mut(chapter.at.block)
                && let What::Text { spans, .. } = &mut block.what
            {
                let own: String = spans.iter().map(|span| span.text.as_str()).collect();
                let bare = |text: &str| {
                    text.chars()
                        .filter(|c| c.is_alphanumeric())
                        .flat_map(char::to_lowercase)
                        .collect::<String>()
                };
                let (own, title) = (bare(&own), bare(&chapter.title));
                if !own.is_empty()
                    && own.len() <= 200
                    && (title.contains(&own) || own.contains(&title))
                {
                    let spans = std::mem::take(spans);
                    block.what = What::Head { level: 2, spans };
                }
            }
        }
        Ok(blocks)
    }
}

#[cfg(test)]
pub(crate) mod tests;
