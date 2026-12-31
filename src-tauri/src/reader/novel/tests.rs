use std::path::Path;
use std::sync::Arc;

use super::super::book::tests::{cbz, png};
use super::super::book::{Book, Trouble, is_novel};
use super::is_back;
use super::text::{Block, Note, Spot, What};

/// An EPUB 3 of these files. `spine`: the ones that are read, in their order.
pub fn epub(path: &Path, spine: &[(&str, &str)], more: &[(&str, Vec<u8>)]) {
    let items: String = spine
        .iter()
        .map(|(name, _)| {
            format!("<item id=\"{name}\" href=\"{name}\" media-type=\"application/xhtml+xml\"/>")
        })
        .collect();
    let refs: String = spine
        .iter()
        .map(|(name, _)| format!("<itemref idref=\"{name}\"/>"))
        .collect();
    let opf = format!(
        "<?xml version=\"1.0\"?><package xmlns=\"http://www.idpf.org/2007/opf\" version=\"3.0\"><metadata/><manifest>{items}\
         <item id=\"nav\" href=\"nav.xhtml\" media-type=\"application/xhtml+xml\" properties=\"nav\"/>\
         <item id=\"ncx\" href=\"toc.ncx\" media-type=\"application/x-dtbncx+xml\"/></manifest><spine>{refs}</spine></package>"
    );
    let mut files: Vec<(String, Vec<u8>)> = vec![
        ("mimetype".into(), b"application/epub+zip".to_vec()),
        (
            "META-INF/container.xml".into(),
            b"<container><rootfiles><rootfile full-path=\"OEBPS/content.opf\"/></rootfiles></container>".to_vec(),
        ),
    ];
    if !more.iter().any(|(name, _)| *name == "OEBPS/content.opf") {
        files.push(("OEBPS/content.opf".into(), opf.into_bytes()));
    }
    for (name, body) in spine {
        files.push((format!("OEBPS/{name}"), page(body).into_bytes()));
    }
    files.extend(
        more.iter()
            .map(|(name, bytes)| ((*name).to_owned(), bytes.clone())),
    );
    let files: Vec<(&str, Vec<u8>)> = files
        .iter()
        .map(|(name, bytes)| (name.as_str(), bytes.clone()))
        .collect();
    cbz(path, &files);
}

fn page(body: &str) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?><!DOCTYPE html><html xmlns=\"http://www.w3.org/1999/xhtml\"><head><title/>\
         <link rel=\"stylesheet\" href=\"css/a.css\"/></head><body>{body}</body></html>"
    )
}

pub fn nav(entries: &[(&str, &str)]) -> (&'static str, Vec<u8>) {
    let list: String = entries
        .iter()
        .map(|(title, href)| format!("<li><a href=\"{href}\">{title}</a></li>"))
        .collect();
    let text = format!(
        "<html><body><nav epub:type=\"landmarks\"><ol><li><a href=\"x\">No</a></li></ol></nav><nav epub:type=\"toc\"><ol>{list}</ol></nav></body></html>"
    );
    ("OEBPS/nav.xhtml", text.into_bytes())
}

/// One part with this in it.
fn blocks(body: &str) -> Vec<Block> {
    with(body, &[])
}

fn with(body: &str, more: &[(&str, Vec<u8>)]) -> Vec<Block> {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    epub(&path, &[("1.xhtml", body)], more);
    Book::open(&path).unwrap().part(0).unwrap()
}

fn words(blocks: &[Block]) -> Vec<String> {
    blocks.iter().map(Block::words).collect()
}

#[test]
fn what_would_run_or_load_does_not_come_through() {
    let body = "<script>steal()</script><style>p{color:red}</style><iframe src=\"http://x/a\"/>\
        <p onclick=\"steal()\" style=\"background:url(http://x/b)\">One<img src=\"http://x/c.png\" alt=\"far\"/> two.</p>\
        <object data=\"d.swf\">Old</object><video src=\"e.mp4\">Film</video><form><input value=\"f\"/><button>Send</button></form>\
        <svg onload=\"steal()\"><text>Drawn</text><script>steal()</script></svg>\
        <p><a href=\"javascript:steal()\">Three</a> <a href=\"http://x/g\">four</a>&#x202E;.</p>";
    let blocks = blocks(body);
    let told = serde_json::to_string(&blocks).unwrap();
    assert_eq!(words(&blocks), ["One two.", "Three four."]);
    for bad in [
        "steal",
        "http",
        "x/",
        "swf",
        "mp4",
        "javascript",
        "Drawn",
        "Send",
        "far",
        "\u{202e}",
        "href",
        "source",
    ] {
        assert!(!told.contains(bad), "{bad} in {told}");
    }
}

#[test]
fn a_tag_that_closes_itself_does_not_hold_the_rest() {
    let body = "<p><a id=\"x\"/>One <i/>two<br></br>three</p><p/><div/><p>Fo&uuml;r &amp; <![CDATA[<b>five</b>]]></p><p>A <b>broken <i>one</p><p>Six > five";
    let blocks = blocks(body);
    assert_eq!(
        words(&blocks),
        [
            "One two\nthree",
            "Foür & <b>five</b>",
            "A broken one",
            "Six > five"
        ]
    );
    let What::Text { spans, .. } = &blocks[0].what else {
        panic!()
    };
    assert_eq!((spans.len(), spans[0].italic), (1, false));
}

#[test]
fn what_carries_meaning_is_kept() {
    let css = b".c{text-align:center} .it{font-style:italic} .sc{font-variant:small-caps} .dot{-epub-text-emphasis-style:sesame} .letter{margin-left:3em} .gone{display:none}".to_vec();
    let body = "<h2><b>Title</b></h2><p class=\"c\">Mid</p><p>A <span class=\"it\">b</span> <em>c</em> <strong>d</strong> <span class=\"sc\">e</span><sup>2</sup></p>\
        <p><ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>と<ruby>日<rt>に</rt>本<rt>ほん</rt></ruby>の<span class=\"dot\">点</span></p>\
        <p class=\"letter\">Dear you</p><p class=\"gone\">No</p><p>\u{3000}Wide</p><p>「Said」</p>\
        <p>* * *</p><p>One<br/><br/>Two</p><p>&#160;</p><p>Three</p><hr/><p>――</p>\
        <ol start=\"3\"><li><p>x</p><p>y</p><ul><li>z</li></ul></li><li>w</li></ol>\
        <table><tr><th>a</th><td>b</td></tr></table><table><tr><td>alone</td></tr></table>";
    let blocks = with(body, &[("OEBPS/css/a.css", css)]);
    let told: Vec<serde_json::Value> = blocks
        .iter()
        .map(|block| serde_json::to_value(block).unwrap())
        .collect();
    let text = |text: &str| serde_json::json!([{ "text": text }]);
    assert_eq!(
        told[0],
        serde_json::json!({ "kind": "head", "level": 2, "spans": text("Title"), "letters": 5 })
    );
    assert_eq!(
        told[1],
        serde_json::json!({ "kind": "text", "spans": text("Mid"), "align": "center", "indent": 0, "flush": false, "letters": 3 })
    );
    assert_eq!(
        told[2]["spans"],
        serde_json::json!([{ "text": "A " }, { "text": "b", "italic": true }, { "text": " " }, { "text": "c", "italic": true }, { "text": " " },
            { "text": "d", "bold": true }, { "text": " " }, { "text": "e", "caps": true }, { "text": "2", "sup": true }])
    );
    assert_eq!(
        told[3]["spans"],
        serde_json::json!([{ "text": "漢字", "ruby": "かんじ" }, { "text": "と" }, { "text": "日", "ruby": "に" }, { "text": "本", "ruby": "ほん" },
            { "text": "の" }, { "text": "点", "dots": true }])
    );
    // The reading is not counted.
    assert_eq!(told[3]["letters"], 7);
    assert_eq!(
        (&told[4]["indent"], &told[4]["spans"]),
        (&serde_json::json!(2), &text("Dear you"))
    );
    assert_eq!(
        (&told[5]["spans"], &told[5]["flush"]),
        (&text("Wide"), &serde_json::json!(false))
    );
    assert_eq!(
        (&told[6]["spans"], &told[6]["flush"]),
        (&text("「Said」"), &serde_json::json!(true))
    );
    assert_eq!(
        told[7],
        serde_json::json!({ "kind": "break", "mark": "* * *", "letters": 0 })
    );
    assert_eq!(
        words(&blocks[8..]),
        [
            "One", "Two", "", "Three", "* * *", "――", "x", "y", "z", "w", "a b", "alone"
        ]
    );
    let items: Vec<(Option<&str>, u8)> = blocks[14..18]
        .iter()
        .map(|block| match &block.what {
            What::Item { mark, depth, .. } => (mark.as_deref(), *depth),
            other => panic!("{other:?}"),
        })
        .collect();
    assert_eq!(
        items,
        [(Some("3."), 1), (None, 1), (Some("•"), 2), (Some("4."), 1)]
    );
    assert_eq!(
        told[18]["rows"],
        serde_json::json!([[{ "head": true, "spans": text("a") }, { "head": false, "spans": text("b") }]])
    );
}

#[test]
fn an_empty_line_after_every_paragraph_says_nothing() {
    let one = "<p>Text.</p><p>&#160;</p>".repeat(20);
    assert_eq!(blocks(&one).len(), 20);
    let few = format!("{}<p>&#160;</p><p>Text.</p>", "<p>Text.</p>".repeat(20));
    assert_eq!(blocks(&few).len(), 22);
}

#[test]
fn notes_and_links_know_where_they_lead() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    let first = "<p id=\"top\">See<a epub:type=\"noteref\" href=\"#n1\">*</a> and<sup><a id=\"b2\" href=\"notes.xhtml#n2\">2</a></sup>, or <a href=\"2.xhtml#half\">later</a>.</p>\
        <aside epub:type=\"footnote\" id=\"n1\"><p>Beside.</p><p>More. <a epub:type=\"backlink\" href=\"#top\">back</a></p></aside>\
        <aside epub:type=\"footnote\" id=\"n9\"><p>Nobody asks for this.</p></aside><p>After.</p>";
    let second = "<p>One.</p><p>Two <a id=\"half\"/>half.</p>";
    let notes =
        "<ol><li id=\"n1\">x</li><li id=\"n2\"><a href=\"1.xhtml#b2\">2</a> At the end.</li></ol>";
    epub(
        &path,
        &[
            ("1.xhtml", first),
            ("2.xhtml", second),
            ("notes.xhtml", notes),
        ],
        &[],
    );
    let book = Book::open(&path).unwrap();
    let blocks = book.part(0).unwrap();
    assert_eq!(
        words(&blocks),
        [
            "See* and2, or later.",
            "Beside.",
            "More.",
            "Nobody asks for this.",
            "After."
        ]
    );
    let What::Text { spans, .. } = &blocks[0].what else {
        panic!()
    };
    assert_eq!(
        spans[1].note,
        Some(Note {
            at: Spot { part: 0, block: 1 },
            count: 2
        })
    );
    assert_eq!(
        spans[3].note,
        Some(Note {
            at: Spot { part: 2, block: 1 },
            count: 1
        })
    );
    assert_eq!(
        (spans[5].to, spans[5].note),
        (Some(Spot { part: 1, block: 1 }), None)
    );
    assert!(matches!(blocks[1].what, What::Note { .. }) && blocks[1].letters == 0);
    assert!(matches!(blocks[3].what, What::Text { .. }));
    // The number in front of the note leads back, and is no note.
    let notes = book.part(2).unwrap();
    let What::Item { spans, .. } = &notes[1].what else {
        panic!()
    };
    assert_eq!(
        (spans[0].to, spans[0].note),
        (Some(Spot { part: 0, block: 0 }), None)
    );
}

#[test]
fn the_contents_come_from_both_kinds_of_list_and_say_where_it_ends() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    let long = format!("<p>{}</p>", "a".repeat(2000));
    let two = format!("<p class=\"t\">Two</p>{long}<h3 id=\"s\">Inside</h3>{long}");
    let spine = [
        ("1.xhtml", "<h1>One</h1><p>abcde</p>"),
        ("2.xhtml", two.as_str()),
        ("3.xhtml", long.as_str()),
        ("4.xhtml", "<p>Buy more</p>"),
        ("5.xhtml", "<p>All rights</p>"),
    ];
    epub(
        &path,
        &spine,
        &[nav(&[
            ("One", "1.xhtml"),
            ("Two", "2.xhtml"),
            ("Lost", "9.xhtml"),
            ("Out", "../../x"),
            ("Copyright Page", "5.xhtml#none"),
        ])],
    );
    let book = Book::open(&path).unwrap();
    let novel = book.text.as_ref().unwrap();
    let told: Vec<(&str, usize, usize)> = novel
        .contents
        .iter()
        .map(|one| (one.title.as_str(), one.at.part, one.from))
        .collect();
    assert_eq!(
        told,
        [
            ("One", 0, 0),
            ("Two", 1, 8),
            ("Copyright Page", 4, 8 + 4009 + 2000 + 7)
        ]
    );
    // The second chapter goes on in the third file. The advert after it is none of it.
    assert_eq!(novel.end, Spot { part: 2, block: 0 });
    assert_eq!(novel.letters, 8 + 4009 + 2000);
    // A title that is only a paragraph.
    assert!(matches!(
        book.part(1).unwrap()[0].what,
        What::Head { level: 2, .. }
    ));

    let ncx = "<ncx><navMap><navPoint id=\"a\"><navLabel><text>Tom &amp; One</text></navLabel><content src=\"1.xhtml\"/></navPoint>\
        <navPoint id=\"b\"><navLabel><text>Two</text></navLabel><content src=\"2.xhtml\"/><navPoint id=\"c\"><navLabel><text>Inside</text></navLabel>\
        <content src=\"2.xhtml#s\"/></navPoint></navPoint></navMap></ncx>";
    epub(&path, &spine, &[("OEBPS/toc.ncx", ncx.into())]);
    let book = Book::open(&path).unwrap();
    let novel = book.text.as_ref().unwrap();
    let told: Vec<(&str, Spot, u8)> = novel
        .contents
        .iter()
        .map(|one| (one.title.as_str(), one.at, one.depth))
        .collect();
    let spot = |part, block| Spot { part, block };
    assert_eq!(
        told,
        [
            ("Tom & One", spot(0, 0), 0),
            ("Two", spot(1, 0), 0),
            ("Inside", spot(1, 2), 1)
        ]
    );
}

#[test]
fn how_far_it_is_and_back() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    epub(
        &path,
        &[
            ("1.xhtml", "<p>aaaa</p><p>bbbb</p>"),
            ("2.xhtml", "<hr/><p>cccc</p><p>dddd</p>"),
        ],
        &[],
    );
    let book = Book::open(&path).unwrap();
    let novel = book.text.as_ref().unwrap();
    let spot = |part, block| Spot { part, block };
    assert_eq!((novel.end, novel.letters), (spot(1, 2), 16));
    for at in [spot(0, 0), spot(0, 1), spot(1, 1), spot(1, 2)] {
        assert_eq!(novel.at_fraction(novel.fraction(at)), at);
    }
    assert_eq!(novel.fraction(spot(1, 1)), 0.5);
    assert_eq!(novel.at_fraction(1.0), spot(1, 2));
    assert!(novel.has(spot(1, 2)) && !novel.has(spot(1, 3)) && !novel.has(spot(2, 0)));
    assert_eq!(book.part(2).unwrap_err(), Trouble::Gone);
}

#[test]
fn a_book_of_pictures_is_a_manga() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    let picture = |number: u32| (format!("OEBPS/i/{number}.png"), png(number, 9));
    let images: Vec<(String, Vec<u8>)> = (1..=12).map(picture).collect();
    let more: Vec<(&str, Vec<u8>)> = images
        .iter()
        .map(|(name, bytes)| (name.as_str(), bytes.clone()))
        .collect();
    let pages = [
        (
            "a.xhtml",
            "<div><svg viewBox=\"0 0 1 1\"><image xlink:href=\"i/3.png\"/></svg></div>",
        ),
        ("b.xhtml", "<p>Vol. 1</p><img src=\"./i/10.png\" alt=\"\"/>"),
        ("c.xhtml", "<img src=\"i/2.PNG\"/><img src=\"i/3.png\"/>"),
    ];
    epub(&path, &pages, &more);
    let book = Book::open(&path).unwrap();
    assert!(book.text.is_none());
    // In the order of the book, not of the names, and each once.
    let widths: Vec<u32> = book
        .pages
        .iter()
        .filter_map(|page| Some(page.size?.0))
        .collect();
    assert_eq!(widths, [3, 10, 2]);
    assert_eq!(
        book.read(1, &Arc::default()).unwrap(),
        (png(10, 9), "image/png")
    );
    assert_eq!(is_novel(&path), Some(false));

    let text = format!(
        "<p>{}</p><p>Look<img src=\"i/5.png\" alt=\"x\"/>here</p><p><img src=\"i/4.png\" alt=\"A cat\"/></p><p><img src=\"i/99.png\" alt=\"Lost\"/></p>",
        "a".repeat(300)
    );
    epub(&path, &[("a.xhtml", &text)], &more);
    let book = Book::open(&path).unwrap();
    let blocks = book.part(0).unwrap();
    let What::Text { spans, .. } = &blocks[1].what else {
        panic!()
    };
    assert_eq!((spans[1].picture, spans[1].text.as_str()), (Some(0), ""));
    let What::Picture {
        picture,
        alt,
        width,
        height,
        ..
    } = &blocks[2].what
    else {
        panic!()
    };
    assert_eq!(
        (*picture, alt.as_str(), *width, *height),
        (1, "A cat", Some(4), Some(9))
    );
    assert_eq!(blocks[3].words(), "Lost");
    assert_eq!(book.read(1, &Arc::default()).unwrap().0, png(4, 9));
    assert_eq!(is_novel(&path), Some(true));
}

#[test]
fn what_cannot_be_read_says_why() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    let locked = |algorithm: &str| {
        let text = format!(
            "<encryption><enc:EncryptedData><enc:EncryptionMethod Algorithm=\"{algorithm}\"/></enc:EncryptedData></encryption>"
        );
        ("META-INF/encryption.xml", text.into_bytes())
    };
    let opened = |spine: &[(&str, &str)], more: &[(&str, Vec<u8>)]| {
        epub(&path, spine, more);
        Book::open(&path).map(|_| ())
    };
    let one = [("1.xhtml", "<p>One</p>")];
    let aes = "http://www.w3.org/2001/04/xmlenc#aes128-cbc";
    assert_eq!(opened(&one, &[locked(aes)]), Err(Trouble::Protected));
    assert_eq!(
        opened(&one, &[("META-INF/encryption.xml", b"\x01\x02".to_vec())]),
        Err(Trouble::Protected)
    );
    assert_eq!(
        opened(&one, &[locked("http://www.idpf.org/2008/embedding")]),
        Ok(())
    );
    assert_eq!(
        opened(
            &one,
            &[("META-INF/encryption.xml", b"<encryption/>".to_vec())]
        ),
        Ok(())
    );
    assert_eq!(
        opened(&[("1.xhtml", "<p> </p>")], &[]),
        Err(Trouble::NoText)
    );
    assert_eq!(
        opened(&[], &[("OEBPS/content.opf", b"nothing".to_vec())]),
        Err(Trouble::NoText)
    );
    std::fs::write(&path, b"PK\x03\x04 no").unwrap();
    assert_eq!(Book::open(&path).unwrap_err(), Trouble::Broken);
}

#[test]
fn a_chapter_that_lies_about_its_size_is_not_read() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    let bomb = "a".repeat(super::MOST_PART as usize + 10);
    epub(&path, &[("1.xhtml", &bomb)], &[]);
    let mut bytes = std::fs::read(&path).unwrap();
    let name = b"OEBPS/1.xhtml";
    let entry = bytes.windows(name.len()).rposition(|w| w == name).unwrap() - 46;
    assert_eq!(&bytes[entry..entry + 4], b"PK\x01\x02");
    bytes[entry + 24..entry + 28].copy_from_slice(&10u32.to_le_bytes());
    std::fs::write(&path, bytes).unwrap();
    assert_eq!(Book::open(&path).unwrap_err(), Trouble::Broken);
}

#[test]
fn a_name_that_leads_out_of_the_book_leads_nowhere() {
    let below = super::below;
    assert_eq!(below("a/b/c.xhtml", "../d.png").as_deref(), Some("a/d.png"));
    assert_eq!(below("a/c.xhtml", "/x/./y").as_deref(), Some("x/y"));
    for out in [
        "../../x",
        "http://x/y",
        "file:///c:/x",
        "//x/y",
        "data:text/html,x",
        "",
        "..",
    ] {
        assert_eq!(below("a/c.xhtml", out), None, "{out}");
    }
}

/// So deep that anything that calls itself for each step would fall over.
#[test]
fn it_can_be_nested_as_deep_as_it_likes() {
    let deep = format!(
        "{}<p>Down here</p>{}<p>Up</p>",
        "<div><span>".repeat(200_000),
        "</span></div>".repeat(200_000)
    );
    assert_eq!(words(&blocks(&deep)), ["Down here", "Up"]);
    let open = "<p><b id=\"1\"><i id=\"2\">x".repeat(50_000);
    assert_eq!(blocks(&open).len(), 50_000);
    let many = "<i/>".repeat(super::text::MOST_TAGS);
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.epub");
    epub(&path, &[("1.xhtml", &many)], &[]);
    assert_eq!(Book::open(&path).unwrap_err(), Trouble::Broken);
}

#[test]
fn notes_are_the_back_of_a_book_only_when_that_is_the_whole_title() {
    for title in ["Notes", " endnotes", "Notas", "注釈", "Copyright Page"] {
        assert!(is_back(title), "{title}");
    }
    for title in [
        "Notes from the Capital",
        "Chapter 9: Footnotes",
        "Afterword",
    ] {
        assert!(!is_back(title), "{title}");
    }
}
