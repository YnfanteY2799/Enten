use std::collections::HashMap;

use quick_xml::escape::{resolve_predefined_entity, unescape};
use quick_xml::events::{BytesStart, Event};
use quick_xml::reader::Reader;
use regex::Regex;
use scraper::{Html, Selector};
use serde_json::Value;
use serde_json_path::JsonPath;

use super::http::{Body, SourceHttp};
use super::manifest::Manifest;
use super::types::{RawRelease, SourceType};
use crate::engine::magnet::infohash_from_magnet;
use crate::error::IpcError;

/// Asks one of the source's addresses, within the hosts and limits of its manifest.
async fn fetch(http: &SourceHttp, manifest: &Manifest, url: &str) -> Result<Body, IpcError> {
    let limits = &manifest.limits;
    http.get(
        url,
        &manifest.allow_hosts(),
        limits.rps,
        limits.timeout_ms,
        limits.cache_sec,
    )
    .await
}

pub async fn search(
    http: &SourceHttp,
    manifest: &Manifest,
    settings: &Value,
    query: &str,
    categories: &[String],
) -> Result<Vec<RawRelease>, IpcError> {
    let url = build_url(manifest, settings, "search", query, categories, 1)?;
    let body = fetch(http, manifest, &url).await?;
    let found = parse_body(manifest, &body, &url)?;
    note_links(http, manifest, &found);
    Ok(found)
}

/// Which source gave which `.torrent` link is kept, so a link can be checked before it is fetched.
fn note_links(http: &SourceHttp, manifest: &Manifest, found: &[RawRelease]) {
    let links = found.iter().filter_map(|one| one.torrent_url.as_deref());
    http.note_links(&manifest.allow_hosts(), links);
}

pub async fn latest(
    http: &SourceHttp,
    manifest: &Manifest,
    settings: &Value,
    categories: &[String],
) -> Result<Vec<RawRelease>, IpcError> {
    let endpoint = if manifest.endpoints.rss.is_some() {
        "rss"
    } else {
        "search"
    };
    let url = build_url(manifest, settings, endpoint, "", categories, 1)?;
    let body = fetch(http, manifest, &url).await?;
    let found = parse_body(manifest, &body, &url)?;
    note_links(http, manifest, &found);
    Ok(found)
}

#[derive(Debug, Clone, Default)]
pub struct CapsInfo {
    pub searching: Vec<String>,
    pub categories: Vec<String>,
}

/// Torznab `t=caps` — fills searching modes and category ids for Test.
pub async fn fetch_caps(
    http: &SourceHttp,
    manifest: &Manifest,
    settings: &Value,
) -> Result<CapsInfo, IpcError> {
    if manifest.type_ != SourceType::Torznab {
        return Ok(CapsInfo::default());
    }
    let url = match build_url(manifest, settings, "caps", "", &[], 1) {
        Ok(u) => u,
        Err(_) => {
            let search = build_url(manifest, settings, "search", "x", &[], 1)?;
            search_url_to_caps(&search)?
        }
    };
    let body = fetch(http, manifest, &url).await?;
    torznab_error(&body)?;
    parse_caps(&body)
}

pub fn parse_caps(body: &[u8]) -> Result<CapsInfo, IpcError> {
    let text = String::from_utf8_lossy(body);
    let mut reader = Reader::from_str(&text);
    reader.config_mut().trim_text(true);
    let mut info = CapsInfo::default();
    let mut buf = Vec::new();
    let mut in_searching = false;
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) | Ok(Event::Empty(e)) => {
                let name = e.name();
                let local = local_name(name.as_ref());
                if local == "searching" {
                    in_searching = true;
                } else if in_searching {
                    let available = e
                        .attributes()
                        .flatten()
                        .find(|a| a.key.as_ref() == "available")
                        .map(|a| attr_value(&a))
                        .unwrap_or_default();
                    if parse_bool(&available) {
                        info.searching.push(local.to_string());
                    }
                } else if (local == "category" || local == "subcat")
                    && let Some(id) = e
                        .attributes()
                        .flatten()
                        .find(|a| a.key.as_ref() == "id")
                        .map(|a| attr_value(&a))
                {
                    let label = e
                        .attributes()
                        .flatten()
                        .find(|a| a.key.as_ref() == "name")
                        .map(|a| attr_value(&a))
                        .unwrap_or_default();
                    info.categories.push(if label.is_empty() {
                        id
                    } else {
                        format!("{id} {label}")
                    });
                }
            }
            Ok(Event::End(e)) => {
                let name = e.name();
                if local_name(name.as_ref()) == "searching" {
                    in_searching = false;
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(IpcError::new("parse", format!("caps XML: {e}"))),
            _ => {}
        }
        buf.clear();
    }
    Ok(info)
}

fn parse_body(
    manifest: &Manifest,
    body: &[u8],
    page_url: &str,
) -> Result<Vec<RawRelease>, IpcError> {
    match manifest.type_ {
        SourceType::Torznab => {
            torznab_error(body)?;
            parse_rss(manifest, body)
        }
        SourceType::Rss => parse_rss(manifest, body),
        SourceType::Json => parse_json(manifest, body),
        SourceType::Html => parse_html(manifest, body, page_url),
        SourceType::Wasm => Err(IpcError::new(
            "unsupported_source",
            "WASM sources are not supported yet (Milestone 17)",
        )),
    }
}

/// Torznab says what went wrong in a document of its own, `<error code="100" description="Invalid API Key"/>`, and mostly
/// with HTTP 200: without this, a source whose key is wrong looks like one that answers and finds nothing.
fn torznab_error(body: &[u8]) -> Result<(), IpcError> {
    let text = String::from_utf8_lossy(body);
    let mut reader = Reader::from_str(&text);
    loop {
        match reader.read_event() {
            Ok(Event::Start(e) | Event::Empty(e)) => {
                if local_name(e.name().as_ref()) != "error" {
                    return Ok(());
                }
                let attribute = |name: &str| {
                    e.attributes()
                        .flatten()
                        .find(|a| local_name(a.key.as_ref()) == name)
                        .map(|a| attr_value(&a))
                        .unwrap_or_default()
                };
                let message = format!(
                    "Torznab error {}: {}",
                    attribute("code"),
                    attribute("description")
                );
                return Err(IpcError::new("source", message));
            }
            // Not XML at all is for the parser that reads the document to say.
            Ok(Event::Eof) | Err(_) => return Ok(()),
            Ok(_) => {}
        }
    }
}

/// Whether a search can be asked of it. One without `{query}` in its address lists its newest whatever is asked.
pub fn can_search(manifest: &Manifest) -> bool {
    let endpoints = &manifest.endpoints;
    endpoints
        .search
        .as_deref()
        .or(endpoints.rss.as_deref())
        .is_some_and(|url| url.contains("{query}"))
}

/// A pasted Torznab address as the template Enten asks: `t=search` and `q={query}` when it has neither, and, `with_key`, a
/// place for the key. A key written in the address is taken out and returned, so it can go to the keychain.
///
/// Why: Jackett and Prowlarr give out the bare endpoint, and a key typed beside it has to be sent somewhere.
/// Works on the text, because the address is a template and may hold `{query}`.
pub(crate) fn torznab_template(url: &str, with_key: bool) -> (String, Option<String>) {
    let (url, fragment) = url.split_once('#').unwrap_or((url, ""));
    let (path, query) = url.split_once('?').unwrap_or((url, ""));
    let mut inline = None;
    let (mut has_type, mut has_query, mut has_key) = (false, false, false);
    let mut pairs: Vec<String> = Vec::new();
    for pair in query.split('&').filter(|pair| !pair.is_empty()) {
        let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
        match name.to_ascii_lowercase().as_str() {
            "t" => has_type = true,
            "q" => {
                has_query = true;
                if value.is_empty() {
                    pairs.push(format!("{name}={{query}}"));
                    continue;
                }
            }
            "apikey" => {
                if !value.is_empty() && !value.starts_with('{') {
                    inline = url::form_urlencoded::parse(pair.as_bytes())
                        .next()
                        .map(|(_, key)| key.into_owned());
                }
                has_key = true;
                pairs.push(format!("{name}={{apikey}}"));
                continue;
            }
            _ => {}
        }
        pairs.push(pair.to_string());
    }
    if !has_type {
        pairs.insert(0, "t=search".into());
    }
    if !has_query {
        pairs.push("q={query}".into());
    }
    if with_key && !has_key {
        pairs.push("apikey={apikey}".into());
    }
    let mut out = format!("{path}?{}", pairs.join("&"));
    if !fragment.is_empty() {
        out.push('#');
        out.push_str(fragment);
    }
    (out, inline)
}

/// Derive a Torznab `t=caps` URL from a search URL by rewriting query pairs (no string surgery).
pub(crate) fn search_url_to_caps(search: &str) -> Result<String, IpcError> {
    let mut url = url::Url::parse(search).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
    let kept: Vec<(String, String)> = url
        .query_pairs()
        .filter(|(k, _)| k != "t" && k != "q")
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    url.set_query(None);
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("t", "caps");
        for (k, v) in &kept {
            pairs.append_pair(k, v);
        }
    }
    Ok(url.into())
}

fn build_url(
    manifest: &Manifest,
    settings: &Value,
    kind: &str,
    query: &str,
    categories: &[String],
    page: u32,
) -> Result<String, IpcError> {
    let template = match kind {
        "search" => manifest
            .endpoints
            .search
            .as_deref()
            .or(manifest.endpoints.rss.as_deref()),
        "rss" => manifest
            .endpoints
            .rss
            .as_deref()
            .or(manifest.endpoints.search.as_deref()),
        "caps" => manifest.endpoints.caps.as_deref(),
        _ => None,
    }
    .ok_or_else(|| IpcError::new("manifest_invalid", format!("no `{kind}` endpoint")))?;

    // `{category}` takes one id, `{categories}` (Torznab) all of them, comma-separated.
    let fallback = manifest
        .categories
        .iter()
        .find(|c| c.default)
        .or_else(|| manifest.categories.first())
        .map(|c| c.id.clone());
    let cats: Vec<String> = if categories.is_empty() {
        fallback.into_iter().collect()
    } else {
        categories.to_vec()
    };
    let cat = cats.first().cloned().unwrap_or_default();
    let all = cats.join(",");

    let mut out = template
        .replace("{base}", &manifest.endpoints.base)
        .replace("{query}", &urlencoding(query))
        .replace("{category}", &urlencoding(&cat))
        .replace("{categories}", &urlencoding(&all))
        .replace("{page}", &page.to_string())
        .replace("{offset}", "0")
        .replace("{limit}", "100");

    if let Some(obj) = settings.as_object() {
        for (k, v) in obj {
            let val = match v {
                Value::String(s) => s.clone(),
                other => other.to_string().trim_matches('"').to_string(),
            };
            let encoded = urlencoding(&val);
            // Manifests use both `{setting.apikey}` and bare `{apikey}` (Torznab examples).
            out = out.replace(&format!("{{setting.{k}}}"), &encoded);
            out = out.replace(&format!("{{{k}}}"), &encoded);
        }
    }
    // Secrets / missing placeholders → empty (caller may fail later).
    while let Some(start) = out.find("{setting.") {
        let rest = &out[start..];
        let Some(end) = rest.find('}') else { break };
        out.replace_range(start..start + end + 1, "");
    }
    out = out.replace("{apikey}", "");
    Ok(out)
}

fn urlencoding(s: &str) -> String {
    url::form_urlencoded::byte_serialize(s.as_bytes()).collect()
}

fn parse_rss(manifest: &Manifest, body: &[u8]) -> Result<Vec<RawRelease>, IpcError> {
    let text = String::from_utf8_lossy(body);
    let mut reader = Reader::from_str(&text);
    // Feeds often carry a bare `&` in a title or link.
    reader.config_mut().allow_dangling_amp = true;

    let mut items = Vec::new();
    let mut buf = Vec::new();
    let mut in_item = false;
    let mut cur: HashMap<String, String> = HashMap::new();
    // The reader splits one text at every entity and CDATA section, so it is collected here
    // and stored when the element ends.
    let mut value = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let name = e.name();
                let local = local_name(name.as_ref());
                if local == "item" || local == "entry" {
                    in_item = true;
                    cur.clear();
                }
                value.clear();
                if in_item {
                    read_attributes(local, &e, &mut cur);
                }
            }
            Ok(Event::Empty(e)) if in_item => {
                let name = e.name();
                read_attributes(local_name(name.as_ref()), &e, &mut cur);
            }
            Ok(Event::Text(t)) => value.push_str(t.as_ref()),
            Ok(Event::CData(t)) => value.push_str(t.as_ref()),
            Ok(Event::GeneralRef(r)) => match r.resolve_char_ref() {
                Ok(Some(c)) => value.push(c),
                _ => match resolve_predefined_entity(r.as_ref()) {
                    Some(text) => value.push_str(text),
                    None => {
                        value.push('&');
                        value.push_str(r.as_ref());
                        value.push(';');
                    }
                },
            },
            Ok(Event::End(e)) => {
                let name = e.name();
                let local = local_name(name.as_ref());
                if local == "item" || local == "entry" {
                    if let Some(rel) = item_to_release(manifest, &cur) {
                        items.push(rel);
                    }
                    in_item = false;
                    cur.clear();
                } else if in_item && !value.trim().is_empty() {
                    cur.insert(local.to_string(), value.trim().to_string());
                }
                value.clear();
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(IpcError::new("parse", format!("RSS/XML: {e}"))),
            _ => {}
        }
        buf.clear();
    }
    Ok(items)
}

/// Item fields that live in attributes instead of text.
fn read_attributes(local: &str, e: &BytesStart<'_>, cur: &mut HashMap<String, String>) {
    if local == "enclosure" {
        for a in e.attributes().flatten() {
            if local_name(a.key.as_ref()) == "url" {
                cur.insert("enclosure".into(), attr_value(&a));
            }
        }
    } else if local == "attr" {
        // `<torznab:attr name="seeders" value="5"/>`. An element of the same name wins.
        let (mut name, mut value) = (String::new(), String::new());
        for a in e.attributes().flatten() {
            match local_name(a.key.as_ref()) {
                "name" => name = attr_value(&a).to_ascii_lowercase(),
                "value" => value = attr_value(&a),
                _ => {}
            }
        }
        if !name.is_empty() && !value.is_empty() {
            cur.entry(name).or_insert(value);
        }
    }
}

fn local_name(name: &str) -> &str {
    name.rsplit([':', '}']).next().unwrap_or(name)
}

fn attr_value(a: &quick_xml::events::attributes::Attribute<'_>) -> String {
    let raw = a.value.as_ref();
    unescape(raw).map_or_else(|_| raw.to_string(), |value| value.into_owned())
}

/// A source may give only the magnet or only the infohash; each one gives the other.
fn fill_either(
    magnet: Option<String>,
    infohash: Option<String>,
) -> (Option<String>, Option<String>) {
    let infohash = infohash.or_else(|| infohash_from_magnet(magnet.as_deref()?).ok());
    let magnet = magnet.or_else(|| Some(format!("magnet:?xt=urn:btih:{}", infohash.as_ref()?)));
    (magnet, infohash)
}

fn item_to_release(manifest: &Manifest, cur: &HashMap<String, String>) -> Option<RawRelease> {
    let title = cur.get("title").cloned().filter(|s| !s.is_empty())?;

    let infohash = cur
        .get("infoHash")
        .or_else(|| cur.get("infohash"))
        .map(|s| s.trim().to_ascii_lowercase());

    let magnet = cur
        .get("magneturl")
        .or_else(|| cur.get("magnetUri"))
        .or_else(|| cur.get("magnet"))
        .cloned()
        .or_else(|| {
            cur.get("enclosure")
                .filter(|u| u.starts_with("magnet:"))
                .cloned()
        })
        .or_else(|| {
            cur.get("link")
                .filter(|u| u.starts_with("magnet:"))
                .cloned()
        });

    let (magnet, infohash) = fill_either(magnet, infohash);

    let torrent_url = cur
        .get("enclosure")
        .filter(|u| !u.starts_with("magnet:"))
        .or_else(|| cur.get("link").filter(|u| u.ends_with(".torrent")))
        .cloned();

    let size_bytes = cur.get("size").and_then(|s| parse_size(s));
    let seeders: Option<u32> = cur.get("seeders").and_then(|s| s.parse().ok());
    // Torznab has no leechers: `peers` counts both sides.
    let leechers = cur
        .get("leechers")
        .and_then(|s| s.parse().ok())
        .or_else(|| {
            let peers: u32 = cur.get("peers")?.parse().ok()?;
            Some(peers.saturating_sub(seeders?))
        });
    let trusted = cur.get("trusted").map(|s| parse_bool(s)).unwrap_or(false);
    let remake = cur.get("remake").map(|s| parse_bool(s)).unwrap_or(false);
    let published_unix = cur
        .get("pubDate")
        .or_else(|| cur.get("updated"))
        .or_else(|| cur.get("published"))
        .and_then(|s| parse_date(s));

    Some(RawRelease {
        title,
        magnet,
        torrent_url,
        infohash,
        size_bytes,
        seeders,
        leechers,
        published_unix,
        trusted,
        remake,
        category: cur
            .get("category")
            .or_else(|| cur.get("categoryId"))
            .cloned(),
        details_url: cur.get("guid").or_else(|| cur.get("link")).cloned(),
        source_id: manifest.id.clone(),
    })
}

const JSON_FIELD_KEYS: &[&str] = &[
    "title",
    "infohash",
    "magnet",
    "torrent",
    "size",
    "seeders",
    "leechers",
    "published",
    "trusted",
    "category",
    "details",
];
const HTML_FIELD_KEYS: &[&str] = JSON_FIELD_KEYS;

struct JsonField {
    path: JsonPath,
    transforms: Vec<String>,
}

struct HtmlField {
    /// `None` means `:scope` (the item element itself).
    selector: Option<Selector>,
    attr: Option<String>,
    regex: Option<Regex>,
    truthy: Option<Vec<String>>,
    transforms: Vec<String>,
}

fn parse_json(manifest: &Manifest, body: &[u8]) -> Result<Vec<RawRelease>, IpcError> {
    let fields = manifest
        .fields
        .as_ref()
        .ok_or_else(|| IpcError::new("manifest_invalid", "json source missing fields"))?;
    let root: Value =
        serde_json::from_slice(body).map_err(|e| IpcError::new("parse", format!("JSON: {e}")))?;
    let items_path = fields
        .get("items")
        .and_then(|v| v.as_str())
        .ok_or_else(|| IpcError::new("manifest_invalid", "fields.items required"))?;
    let items = JsonPath::parse(items_path)
        .map_err(|e| IpcError::new("manifest_invalid", e.to_string()))?;
    let compiled = compile_json_fields(fields)?;
    let mut out = Vec::new();
    for node in items.query(&root).all() {
        if let Some(rel) = json_item_to_release(manifest, &compiled, node) {
            out.push(rel);
        }
    }
    Ok(out)
}

fn compile_json_fields(fields: &Value) -> Result<HashMap<&'static str, JsonField>, IpcError> {
    let mut out = HashMap::new();
    for &key in JSON_FIELD_KEYS {
        let Some(spec) = fields.get(key) else {
            continue;
        };
        let path_str = if let Some(s) = spec.as_str() {
            s
        } else {
            spec.get("path").and_then(|v| v.as_str()).ok_or_else(|| {
                IpcError::new("manifest_invalid", format!("fields.{key} needs path"))
            })?
        };
        let rel = path_str
            .strip_prefix("$.")
            .map(|s| format!("$.{s}"))
            .unwrap_or_else(|| path_str.to_string());
        let path = JsonPath::parse(&rel)
            .map_err(|e| IpcError::new("manifest_invalid", format!("fields.{key}: {e}")))?;
        let transforms = spec
            .get("transform")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| t.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        out.insert(key, JsonField { path, transforms });
    }
    Ok(out)
}

fn json_item_to_release(
    manifest: &Manifest,
    fields: &HashMap<&'static str, JsonField>,
    item: &Value,
) -> Option<RawRelease> {
    let title = field_string(fields, item, "title")?;
    let infohash = field_string(fields, item, "infohash").map(|s| s.to_ascii_lowercase());
    let magnet = field_string(fields, item, "magnet");
    let (magnet, infohash) = fill_either(magnet, infohash);
    Some(RawRelease {
        title,
        magnet,
        torrent_url: field_string(fields, item, "torrent"),
        infohash,
        size_bytes: field_string(fields, item, "size").and_then(|s| parse_size(&s)),
        seeders: field_string(fields, item, "seeders").and_then(|s| s.parse().ok()),
        leechers: field_string(fields, item, "leechers").and_then(|s| s.parse().ok()),
        published_unix: field_string(fields, item, "published").and_then(|s| parse_date(&s)),
        trusted: field_string(fields, item, "trusted")
            .map(|s| parse_bool(&s))
            .unwrap_or(false),
        remake: false,
        category: field_string(fields, item, "category"),
        details_url: field_string(fields, item, "details"),
        source_id: manifest.id.clone(),
    })
}

fn field_string(
    fields: &HashMap<&'static str, JsonField>,
    item: &Value,
    key: &str,
) -> Option<String> {
    let spec = fields.get(key)?;
    let found = spec.path.query(item);
    let node = found.first()?;
    let mut s = match node {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => node.to_string(),
    };
    for t in &spec.transforms {
        s = apply_transform(t, &s, None);
    }
    Some(s)
}

fn parse_html(
    manifest: &Manifest,
    body: &[u8],
    page_url: &str,
) -> Result<Vec<RawRelease>, IpcError> {
    let fields = manifest
        .fields
        .as_ref()
        .ok_or_else(|| IpcError::new("manifest_invalid", "html source missing fields"))?;
    let items_sel = fields
        .get("items")
        .and_then(|v| v.as_str())
        .ok_or_else(|| IpcError::new("manifest_invalid", "fields.items selector required"))?;
    let html = Html::parse_document(&String::from_utf8_lossy(body));
    let items =
        Selector::parse(items_sel).map_err(|e| IpcError::new("manifest_invalid", e.to_string()))?;
    let compiled = compile_html_fields(fields)?;
    let mut out = Vec::new();
    for el in html.select(&items) {
        if let Some(rel) = html_item_to_release(manifest, &compiled, &el, page_url) {
            out.push(rel);
        }
    }
    Ok(out)
}

fn compile_html_fields(fields: &Value) -> Result<HashMap<&'static str, HtmlField>, IpcError> {
    let mut out = HashMap::new();
    for &key in HTML_FIELD_KEYS {
        let Some(spec) = fields.get(key) else {
            continue;
        };
        let selector = spec
            .get("selector")
            .and_then(|v| v.as_str())
            .ok_or_else(|| {
                IpcError::new("manifest_invalid", format!("fields.{key} needs selector"))
            })?;
        let compiled_sel = if selector == ":scope" {
            None
        } else {
            Some(
                Selector::parse(selector)
                    .map_err(|e| IpcError::new("manifest_invalid", format!("fields.{key}: {e}")))?,
            )
        };
        let attr = spec
            .get("attr")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        let regex = match spec.get("regex").and_then(|v| v.as_str()) {
            Some(pat) => Some(Regex::new(pat).map_err(|e| {
                IpcError::new("manifest_invalid", format!("fields.{key} regex: {e}"))
            })?),
            None => None,
        };
        let truthy = spec.get("truthy").and_then(|v| v.as_array()).map(|arr| {
            arr.iter()
                .filter_map(|t| t.as_str().map(str::to_string))
                .collect()
        });
        let transforms = spec
            .get("transform")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| t.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        out.insert(
            key,
            HtmlField {
                selector: compiled_sel,
                attr,
                regex,
                truthy,
                transforms,
            },
        );
    }
    Ok(out)
}

fn html_item_to_release(
    manifest: &Manifest,
    fields: &HashMap<&'static str, HtmlField>,
    el: &scraper::ElementRef<'_>,
    page_url: &str,
) -> Option<RawRelease> {
    let title = html_field(fields, el, "title", page_url)?;
    let magnet = html_field(fields, el, "magnet", page_url);
    let infohash = html_field(fields, el, "infohash", page_url).map(|s| s.to_ascii_lowercase());
    let (magnet, infohash) = fill_either(magnet, infohash);
    Some(RawRelease {
        title,
        magnet,
        torrent_url: html_field(fields, el, "torrent", page_url),
        infohash,
        size_bytes: html_field(fields, el, "size", page_url).and_then(|s| parse_size(&s)),
        seeders: html_field(fields, el, "seeders", page_url).and_then(|s| s.parse().ok()),
        leechers: html_field(fields, el, "leechers", page_url).and_then(|s| s.parse().ok()),
        published_unix: html_field(fields, el, "published", page_url)
            .and_then(|s| s.parse::<i64>().ok().or_else(|| parse_date(&s))),
        trusted: html_field(fields, el, "trusted", page_url)
            .map(|s| parse_bool(&s))
            .unwrap_or(false),
        remake: false,
        category: html_field(fields, el, "category", page_url),
        details_url: html_field(fields, el, "details", page_url),
        source_id: manifest.id.clone(),
    })
}

fn html_field(
    fields: &HashMap<&'static str, HtmlField>,
    el: &scraper::ElementRef<'_>,
    key: &str,
    page_url: &str,
) -> Option<String> {
    let spec = fields.get(key)?;
    let node = match &spec.selector {
        None => *el,
        Some(sel) => el.select(sel).next()?,
    };
    let mut s = if let Some(attr) = &spec.attr {
        node.value().attr(attr)?.to_string()
    } else {
        node.text().collect::<String>()
    };
    if let Some(re) = &spec.regex {
        let caps = re.captures(&s)?;
        s = caps
            .get(1)
            .or_else(|| caps.get(0))
            .map(|m| m.as_str().to_string())?;
    }
    // truthy before bool transform — class token "trusted" must match before it becomes "true".
    if let Some(truthy) = &spec.truthy {
        let ok = truthy
            .iter()
            .any(|needle| s.split_whitespace().any(|w| w == needle) || s == *needle);
        s = if ok { "true".into() } else { "false".into() };
    } else {
        for t in &spec.transforms {
            s = apply_transform(t, &s, Some(page_url));
        }
    }
    Some(s.trim().to_string())
}

fn apply_transform(name: &str, s: &str, base: Option<&str>) -> String {
    match name {
        "lower" => s.to_ascii_lowercase(),
        "trim" => s.trim().to_string(),
        "int" => s.chars().filter(|c| c.is_ascii_digit()).collect::<String>(),
        "bool" => if parse_bool(s) { "true" } else { "false" }.into(),
        "size" => parse_size(s)
            .map(|n| n.to_string())
            .unwrap_or_else(|| s.into()),
        "magnet_to_infohash" => infohash_from_magnet(s).unwrap_or_default(),
        "absolute_url" => match base.and_then(|b| url::Url::parse(b).ok()) {
            Some(b) => b
                .join(s)
                .map(|u| u.to_string())
                .unwrap_or_else(|_| s.to_string()),
            None => s.to_string(),
        },
        "unix" | "date" => s.to_string(),
        _ => s.to_string(),
    }
}

pub fn parse_bool(s: &str) -> bool {
    matches!(
        s.trim().to_ascii_lowercase().as_str(),
        "yes" | "true" | "1" | "trusted"
    )
}

pub fn parse_size(s: &str) -> Option<u64> {
    let t = s.trim().replace(',', "");
    if let Ok(n) = t.parse::<u64>() {
        return Some(n);
    }
    let mut parts = t.split_whitespace();
    let num: f64 = parts.next()?.parse().ok()?;
    let unit = parts.next().unwrap_or("B").to_ascii_lowercase();
    let mult = match unit.as_str() {
        "b" => 1.0,
        "kb" | "kib" => 1024.0,
        "mb" | "mib" => 1024.0 * 1024.0,
        "gb" | "gib" => 1024.0 * 1024.0 * 1024.0,
        "tb" | "tib" => 1024.0 * 1024.0 * 1024.0 * 1024.0,
        _ => return None,
    };
    Some((num * mult) as u64)
}

fn parse_date(s: &str) -> Option<i64> {
    if let Ok(n) = s.parse::<i64>() {
        return Some(n);
    }
    chrono::DateTime::parse_from_rfc2822(s)
        .or_else(|_| chrono::DateTime::parse_from_rfc3339(s))
        .ok()
        .map(|d| d.timestamp())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::manifest::parse_manifest;

    fn feed(type_: &str, item: &str) -> RawRelease {
        let manifest = parse_manifest(
            &serde_json::json!({
                "schema": 1, "id": "test.feed", "name": "Feed", "version": "1.0.0",
                "mode": "anime", "lang": "en", "type": type_,
                "endpoints": { "base": "https://x.example", "search": "https://x.example/?q={query}" },
                "permissions": { "hosts": ["x.example"] }
            })
            .to_string(),
        )
        .unwrap();
        let xml =
            format!("<rss xmlns:torznab=\"t\"><channel>\n<item>{item}</item>\n</channel></rss>");
        parse_rss(&manifest, xml.as_bytes()).unwrap().remove(0)
    }

    const HASH: &str = "abcdef0123456789abcdef0123456789abcdef01";

    #[test]
    fn rss_text_keeps_everything_around_an_entity() {
        let rel = feed(
            "rss",
            &format!(
                "<title> Spice &amp; Wolf &#8211; 01 </title>\n<link>magnet:?xt=urn:btih:{HASH}&amp;dn=x</link>"
            ),
        );
        assert_eq!(rel.title, "Spice & Wolf \u{2013} 01");
        assert_eq!(
            rel.magnet.unwrap(),
            format!("magnet:?xt=urn:btih:{HASH}&dn=x")
        );
        assert_eq!(rel.infohash.as_deref(), Some(HASH));
    }

    /// The same torrent has to get the same infohash from every source, or its rows are not merged.
    #[test]
    fn a_base32_magnet_gives_the_hex_infohash() {
        let rel = feed(
            "rss",
            "<title>A</title><link>magnet:?xt=urn:btih:Z7QRDHYSJCA4U4HXGBXTFYUSDFGIRQMV</link>",
        );
        assert_eq!(
            rel.infohash.as_deref(),
            Some("cfe1119f124881ca70f7306f32e292194c88c195")
        );
    }

    #[test]
    fn rss_accepts_cdata_and_a_bare_ampersand() {
        let rel = feed("rss", "<title><![CDATA[Spice & Wolf]]> & more</title>");
        assert_eq!(rel.title, "Spice & Wolf & more");
    }

    #[test]
    fn enclosure_url_is_unescaped() {
        let rel = feed(
            "rss",
            "<title>A</title><enclosure url=\"https://x.example/dl?a=1&amp;b=2\"/>",
        );
        assert_eq!(
            rel.torrent_url.as_deref(),
            Some("https://x.example/dl?a=1&b=2")
        );
    }

    #[test]
    fn torznab_attributes_fill_the_release() {
        let rel = feed(
            "torznab",
            &format!(
                "<title>Show - 01</title><size>100</size>\
                 <enclosure url=\"https://x.example/dl\" type=\"application/x-bittorrent\"/>\
                 <torznab:attr name=\"seeders\" value=\"50\"/><torznab:attr name=\"peers\" value=\"57\"/>\
                 <torznab:attr name=\"size\" value=\"999\"/><torznab:attr name=\"infohash\" value=\"{HASH}\"></torznab:attr>"
            ),
        );
        assert_eq!((rel.seeders, rel.leechers), (Some(50), Some(7)));
        assert_eq!(rel.size_bytes, Some(100));
        assert_eq!(rel.infohash.as_deref(), Some(HASH));
        assert!(rel.magnet.is_some());
    }
}
