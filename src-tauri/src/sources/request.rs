//! What one source is asked for a search: the query and the categories.

use serde_json::Value;

use super::manifest::Manifest;
use super::types::SearchFilters;
use crate::settings::Mode;

const SPANISH: &str = "(spanish|español|espanol|castellano|latino|latam|esp|spa)";

/// The query and categories to send. The categories are the ones picked on the source's sheet
/// (`settings.categories`) that fit `mode`; with none picked, the source's default for `mode` (a
/// manifest can mark one default per mode).
///
/// Nyaa reads `(a|b)` as "a or b", so a language filter there also widens the query: the newest
/// 75 releases of a show rarely hold its dubs. Spanish subtitles sit in *Non-English-translated*,
/// so a Spanish (or multi-sub) filter asks every anime or literature category. The filter itself
/// still runs on every row (`aggregate.rs`); this only brings the rows in.
///
/// @example `plan(&nyaa, Mode::Anime, "frieren", &es_audio) == ("frieren (spanish|…)", Some("1_0"))`
pub fn plan(
    manifest: &Manifest,
    mode: Mode,
    query: &str,
    filters: &SearchFilters,
    settings: &Value,
) -> (String, Vec<String>) {
    let category = categories(manifest, mode, settings);
    let host = host(&manifest.endpoints.base);
    let nyaa = host == "nyaa.si" || host.ends_with(".nyaa.si");
    if !nyaa || query.trim().is_empty() {
        return (query.to_owned(), category);
    }
    let query = without(query, filters);
    if !filters.wants_language() {
        return (query, category);
    }

    let audio = filters.audio.as_deref();
    let subs = filters.subs.as_deref();
    let mut groups: Vec<&str> = Vec::new();
    match audio {
        Some("en") => groups.push("(english|eng|dub|dubs|dubbed|dual|multi)"),
        Some("dual") => groups.push("(dual|multi)"),
        Some(code) if code.starts_with("es") => groups.push(SPANISH),
        _ => {}
    }
    match subs {
        // Spanish words only: "multi" fills Nyaa's 75 rows with multi-sub releases and pushes the
        // Spanish fansubs out. A multi-sub release that lists `SPA` still comes in.
        Some(code) if code.starts_with("es") => groups.push(SPANISH),
        Some("multi") => groups.push("(multi|multisub|multisubs|subtitle)"),
        _ => {}
    }
    groups.dedup();

    let spanish_or_multi = |v: Option<&str>| v.is_some_and(|c| c.starts_with("es") || c == "multi");
    let category = if host == "nyaa.si" && (spanish_or_multi(audio) || spanish_or_multi(subs)) {
        vec![if mode == Mode::Manga { "3_0" } else { "1_0" }.to_owned()]
    } else {
        category
    };

    let mut widened = query.trim().to_owned();
    for group in groups {
        widened.push(' ');
        widened.push_str(group);
    }
    (widened, category)
}

/// Nyaa reads `-word` as "not this one", so its 75 rows are not filled with what is left out. Only what is one word for it
/// too.
fn without(query: &str, filters: &SearchFilters) -> String {
    let mut out = query.to_owned();
    for word in filters.left_out() {
        if word.chars().all(|c| c.is_ascii_alphanumeric()) {
            out.push_str(" -");
            out.push_str(word);
        }
    }
    out
}

fn categories(manifest: &Manifest, mode: Mode, settings: &Value) -> Vec<String> {
    let fits = |c: &&super::manifest::Category| c.mode.is_none_or(|m| m.matches(mode));
    let wanted = settings.get("categories").and_then(Value::as_array);
    let picked: Vec<String> = manifest
        .categories
        .iter()
        .filter(fits)
        .filter(|c| wanted.is_some_and(|w| w.iter().any(|v| v.as_str() == Some(c.id.as_str()))))
        .map(|c| c.id.clone())
        .collect();
    if !picked.is_empty() {
        return picked;
    }
    manifest
        .categories
        .iter()
        .filter(fits)
        .find(|c| c.default)
        .or_else(|| manifest.categories.iter().find(fits))
        .map(|c| c.id.clone())
        .into_iter()
        .collect()
}

fn host(base: &str) -> String {
    let rest = base.split_once("://").map_or(base, |(_, rest)| rest);
    rest.split(['/', ':', '?'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::manifest::parse_manifest;

    fn nyaa() -> Manifest {
        parse_manifest(include_str!(
            "../../../docs/reference/schema/examples/community.nyaa-si.json"
        ))
        .expect("nyaa manifest")
    }

    fn filters(audio: Option<&str>, subs: Option<&str>) -> SearchFilters {
        SearchFilters {
            audio: audio.map(Into::into),
            subs: subs.map(Into::into),
            ..SearchFilters::default()
        }
    }

    #[test]
    fn nyaa_is_told_what_to_leave_out() {
        let m = nyaa();
        let filters = SearchFilters {
            exclude: Some(vec!["720p".into(), "multi sub".into(), "dub".into()]),
            ..SearchFilters::default()
        };
        let asked = |query: &str| plan(&m, Mode::Anime, query, &filters, &Value::Null).0;
        assert_eq!(asked("frieren"), "frieren -720p -dub");
        assert_eq!(asked(""), "", "its newest page is never narrowed");
    }

    #[test]
    fn default_category_follows_the_mode() {
        let m = nyaa();
        assert_eq!(
            plan(
                &m,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                &Value::Null
            ),
            ("frieren".into(), vec!["1_2".to_string()])
        );
        assert_eq!(
            plan(
                &m,
                Mode::Manga,
                "frieren",
                &SearchFilters::default(),
                &Value::Null
            ),
            ("frieren".into(), vec!["3_1".to_string()])
        );
    }

    #[test]
    fn spanish_widens_query_and_category() {
        let (q, cat) = plan(
            &nyaa(),
            Mode::Anime,
            " frieren ",
            &filters(Some("es-419"), None),
            &Value::Null,
        );
        assert_eq!(q, format!("frieren {SPANISH}"));
        assert_eq!(cat, ["1_0"]);
        let (q, cat) = plan(
            &nyaa(),
            Mode::Anime,
            "frieren",
            &filters(Some("es"), Some("es")),
            &Value::Null,
        );
        // The same Spanish words for both: one group.
        assert_eq!(q, format!("frieren {SPANISH}"));
        assert_eq!(cat, ["1_0"]);
    }

    #[test]
    fn english_and_japanese_keep_the_category() {
        let (q, cat) = plan(
            &nyaa(),
            Mode::Anime,
            "frieren",
            &filters(Some("en"), None),
            &Value::Null,
        );
        assert!(q.starts_with("frieren (english|"));
        assert_eq!(cat, ["1_2"]);
        let (q, _) = plan(
            &nyaa(),
            Mode::Anime,
            "frieren",
            &filters(Some("ja"), Some("en")),
            &Value::Null,
        );
        assert_eq!(q, "frieren");
    }

    #[test]
    fn picked_categories_replace_the_default_for_their_mode_only() {
        let m = nyaa();
        let picked = serde_json::json!({ "categories": ["1_3", "1_4", "3_1", "nope"] });
        assert_eq!(
            plan(
                &m,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                &picked
            )
            .1,
            ["1_3", "1_4"]
        );
        assert_eq!(
            plan(
                &m,
                Mode::Manga,
                "frieren",
                &SearchFilters::default(),
                &picked
            )
            .1,
            ["3_1"]
        );
        // A pick that no longer fits leaves the default.
        let stale = serde_json::json!({ "categories": ["gone"] });
        assert_eq!(
            plan(
                &m,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                &stale
            )
            .1,
            ["1_2"]
        );
    }

    #[test]
    fn other_sources_get_the_query_as_typed() {
        let mut m = nyaa();
        m.endpoints.base = "https://tracker.example".into();
        assert_eq!(
            plan(
                &m,
                Mode::Anime,
                "frieren",
                &filters(Some("es"), None),
                &Value::Null
            )
            .0,
            "frieren"
        );
    }
}
