//! Audio and subtitle languages a release name states. Pure.
//!
//! Release names say it in a few ways, all seen on Nyaa:
//! - a list closed by a marker: `(English, Japanese, Spanish Dubs)`, `[English Dub]`, `Eng-Subs`
//! - a marker opening a run: `Sub. Español Latino`, `Audio Latino`, `[Multiple Subtitle] [ENG][SPA-LA]`
//! - flags: `Dual-Audio`, `Multi-Audio`, `MULTi`, `MultiSub`, `VF`, `VOSTFR`
//! - bare codes with no marker: `[JAP/ENG/SPA]`, `[ES-ES]`. Those go to `unspecified`: the name does
//!   not say whether they are the audio or the subtitles.

use serde::{Deserialize, Serialize};

/// Languages as BCP 47 codes: `ja`, `en`, `es`, `es-419` (Latin America), `es-ES` (Spain), `pt`, `fr`…
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Languages {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub audio: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub subs: Vec<String>,
    /// Named with no word saying audio or subtitles.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub unspecified: Vec<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub dual_audio: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub multi_audio: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub multi_subs: bool,
}

fn is_false(value: &bool) -> bool {
    !*value
}

impl Languages {
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Marker {
    Audio,
    Subs,
}

enum Word {
    Lang(&'static str),
    /// A title-case code (`Ita`, `Eng`): a language only inside a run or right before a marker.
    Weak(&'static str),
    Marker(Marker),
    Other,
}

struct Token {
    word: Word,
    /// Bracket group the token sits in; 0 outside any bracket.
    segment: usize,
}

/// Reads the languages out of a release name.
///
/// @example `detect("[Yameii] Frieren - S02E10 [English Dub] [CR WEB-DL 1080p]").audio == ["en"]`
pub fn detect(title: &str) -> Languages {
    let mut out = Languages::default();
    let tokens = tokenize(title, &mut out);
    let mut claimed = vec![false; tokens.len()];

    for (i, token) in tokens.iter().enumerate() {
        let Word::Marker(marker) = token.word else {
            continue;
        };
        // A marker followed by languages opens a run: `Sub. Español Latino`, `Subs.Ita.Eng`.
        let mut j = i + 1;
        let mut opened = false;
        // Title-case codes keep a run going only inside the marker's own bracket group.
        while let Some(code) = tokens.get(j).and_then(|t| match t.word {
            Word::Lang(code) => Some(code),
            Word::Weak(code) if t.segment == token.segment => Some(code),
            _ => None,
        }) {
            if !claimed[j] {
                push(target(&mut out, marker), code);
                claimed[j] = true;
            }
            opened = true;
            j += 1;
        }
        if opened {
            continue;
        }
        // Otherwise it closes a list in its own bracket group: `[English Dub]`, `(English, Spanish Dubs)`.
        let mut list = Vec::new();
        for k in (0..i).rev() {
            if tokens[k].segment != token.segment || matches!(tokens[k].word, Word::Marker(_)) {
                break;
            }
            match tokens[k].word {
                Word::Lang(code) if !claimed[k] => list.push((k, code)),
                Word::Weak(code) if !claimed[k] && k + 1 == i => list.push((k, code)),
                _ => {}
            }
        }
        for (k, code) in list.into_iter().rev() {
            push(target(&mut out, marker), code);
            claimed[k] = true;
        }
    }

    for (token, claimed) in tokens.iter().zip(claimed) {
        if let Word::Lang(code) = token.word
            && !claimed
        {
            push(&mut out.unspecified, code);
        }
    }
    out
}

fn target(out: &mut Languages, marker: Marker) -> &mut Vec<String> {
    match marker {
        Marker::Audio => &mut out.audio,
        Marker::Subs => &mut out.subs,
    }
}

fn push(list: &mut Vec<String>, code: &str) {
    if !list.iter().any(|c| c == code) {
        list.push(code.to_owned());
    }
}

/// Splits the name into words, sets the flags, and leaves out the release group (the leading bracket).
fn tokenize(title: &str, out: &mut Languages) -> Vec<Token> {
    let mut tokens = Vec::new();
    let mut segment = 0usize;
    let mut depth = 0usize;
    let mut next_segment = 1usize;
    let mut skip_group = title.trim_start().starts_with(['[', '【']);
    let mut word = String::new();
    let mut words: Vec<(String, usize, bool)> = Vec::new();

    fn flush(
        word: &mut String,
        segment: usize,
        skip: bool,
        words: &mut Vec<(String, usize, bool)>,
    ) {
        if !word.is_empty() {
            words.push((std::mem::take(word), segment, skip));
        }
    }

    for ch in title.chars() {
        match ch {
            '[' | '(' | '{' | '【' => {
                flush(&mut word, segment, skip_group, &mut words);
                depth += 1;
                if depth == 1 {
                    segment = next_segment;
                    next_segment += 1;
                }
            }
            ']' | ')' | '}' | '】' => {
                flush(&mut word, segment, skip_group, &mut words);
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    segment = 0;
                    skip_group = false;
                }
            }
            c if c.is_alphanumeric() || c == '-' => word.push(c),
            _ => flush(&mut word, segment, skip_group, &mut words),
        }
    }
    flush(&mut word, segment, skip_group, &mut words);

    let mut i = 0;
    while i < words.len() {
        let (raw, seg, skip) = &words[i];
        i += 1;
        if *skip {
            continue;
        }
        let lower = raw.trim_matches('-').to_lowercase();
        if lower.is_empty() {
            continue;
        }
        let next = words.get(i).map(|(w, _, _)| w.to_lowercase());

        // Flags first: they say "many", not which.
        match lower.as_str() {
            "dual" | "dual-audio" | "dualaudio" => {
                out.dual_audio = true;
                if next.as_deref() == Some("audio") {
                    i += 1;
                }
                continue;
            }
            "multi-audio" | "multiaudio" => {
                out.multi_audio = true;
                continue;
            }
            "multisub" | "multisubs" | "multi-sub" | "multi-subs" | "multiple-subtitle"
            | "multiple-subtitles" => {
                out.multi_subs = true;
                continue;
            }
            "multi" | "multiple" => {
                match next.as_deref() {
                    Some("sub" | "subs" | "subtitle" | "subtitles") => {
                        out.multi_subs = true;
                        // `[Multiple Subtitle] [ENG][SPA]` still opens a run: keep the marker.
                        tokens.push(Token {
                            word: Word::Marker(Marker::Subs),
                            segment: words[i].1,
                        });
                        i += 1;
                    }
                    Some("audio") => {
                        out.multi_audio = true;
                        i += 1;
                    }
                    // Scene names: `MULTi` alone means many audio tracks.
                    _ if lower == "multi" => out.multi_audio = true,
                    _ => {}
                }
                continue;
            }
            // French scene tags carry the side in the word.
            "vf" | "vff" | "vfq" | "truefrench" => {
                push(&mut out.audio, "fr");
                continue;
            }
            "vostfr" | "subfrench" => {
                push(&mut out.subs, "fr");
                continue;
            }
            _ => {}
        }

        let word = if let Some(marker) = marker(&lower) {
            Word::Marker(marker)
        } else if let Some(word) = language(&lower, raw) {
            word
        } else if lower.contains('-') {
            // `Eng-Subs`, `Spanish-Dub`: split and read the parts.
            let parts: Vec<&str> = lower.split('-').filter(|p| !p.is_empty()).collect();
            let raw_parts: Vec<&str> = raw.split('-').filter(|p| !p.is_empty()).collect();
            for (part, raw_part) in parts.iter().zip(raw_parts) {
                let word = if let Some(m) = marker(part) {
                    Word::Marker(m)
                } else {
                    language(part, raw_part).unwrap_or(Word::Other)
                };
                tokens.push(Token {
                    word,
                    segment: *seg,
                });
            }
            continue;
        } else {
            Word::Other
        };
        tokens.push(Token {
            word,
            segment: *seg,
        });
    }
    tokens
}

fn marker(lower: &str) -> Option<Marker> {
    match lower {
        "sub" | "subs" | "subbed" | "subtitle" | "subtitles" | "subtitled" | "subtitulado"
        | "subtitulada" | "subtitulos" | "subtítulos" | "legendado" | "softsub" | "softsubs"
        | "hardsub" | "hardsubs" => Some(Marker::Subs),
        "dub" | "dubs" | "dubbed" | "doblaje" | "doblado" | "doblada" | "dublado" | "audio"
        | "audios" => Some(Marker::Audio),
        _ => None,
    }
}

/// A language word. Short codes count in capitals (`SPA`, `ENG`); in title case (`Spa`) they are weak,
/// so a title like "Spa Day" stays words.
fn language(lower: &str, raw: &str) -> Option<Word> {
    full_name(lower).map(Word::Lang).or_else(|| {
        let code = short_code(lower)?;
        let caps = raw.chars().all(|c| !c.is_alphabetic() || c.is_uppercase());
        let titled = lower.len() == 3 && raw.chars().next().is_some_and(char::is_uppercase);
        if caps {
            Some(Word::Lang(code))
        } else if titled {
            Some(Word::Weak(code))
        } else {
            None
        }
    })
}

fn full_name(lower: &str) -> Option<&'static str> {
    match lower {
        "japanese" | "japonés" | "japones" | "japonais" => Some("ja"),
        "english" | "inglés" | "ingles" | "anglais" => Some("en"),
        "spanish" | "español" | "espanol" | "espagnol" => Some("es"),
        "latino" | "latinoamericano" | "latam" | "es-la" | "es-419" | "es-mx" | "spa-la"
        | "esp-la" => Some("es-419"),
        "castellano" | "castilian" | "es-es" | "spa-es" | "esp-es" => Some("es-ES"),
        "portuguese" | "português" | "portugues" | "pt-br" | "por-br" | "brazilian" => Some("pt"),
        "french" | "français" | "francais" | "francés" | "frances" => Some("fr"),
        "german" | "deutsch" | "alemán" | "aleman" => Some("de"),
        "italian" | "italiano" => Some("it"),
        "hindi" => Some("hi"),
        "tamil" => Some("ta"),
        "russian" | "русский" => Some("ru"),
        "arabic" => Some("ar"),
        "chinese" | "mandarin" => Some("zh"),
        "korean" => Some("ko"),
        _ => None,
    }
}

fn short_code(lower: &str) -> Option<&'static str> {
    match lower {
        "jpn" | "jap" | "jp" | "ja" => Some("ja"),
        "eng" | "en" => Some("en"),
        "spa" | "esp" | "es" => Some("es"),
        "lat" => Some("es-419"),
        "cast" => Some("es-ES"),
        "por" | "pt" => Some("pt"),
        "fre" | "fra" | "fr" => Some("fr"),
        "ger" | "deu" | "de" => Some("de"),
        "ita" => Some("it"),
        "rus" => Some("ru"),
        "ara" => Some("ar"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn langs(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn dub_list_closed_by_marker() {
        let l = detect(
            "[ToonsHub] Frieren: Beyond Journey's End - 12 (Multi-Audio 1080p x264 AAC) [Multi-Subs] (English, Japanese, Hindi, Tamil, Spanish, French, German, Italian, Portuguese Dubs)",
        );
        assert_eq!(
            l.audio,
            langs(&["en", "ja", "hi", "ta", "es", "fr", "de", "it", "pt"])
        );
        assert!(l.multi_audio && l.multi_subs);
        assert!(l.subs.is_empty() && l.unspecified.is_empty());
    }

    #[test]
    fn multi_sub_then_dub_list_in_the_next_group() {
        let l = detect(
            "[AUTISM] Sousou no Frieren - S01v2 (BD Remux 1080p AVC FLAC/TrueHD/AAC 2.0/5.1) [Dual-Audio, Multi-Audio, Multi-Sub] (English, 汉语, Filipino, Français, Deutsch, Español, Tiếng Việt Dubs)",
        );
        assert_eq!(l.audio, langs(&["en", "fr", "de", "es"]));
        assert!(l.dual_audio && l.multi_audio && l.multi_subs);
        assert!(l.subs.is_empty());
    }

    #[test]
    fn english_dub_tag() {
        let l = detect(
            "[Yameii] Frieren: Beyond Journey's End - S02E10 [English Dub] [CR WEB-DL 1080p H264 AAC] [60B4DD4F]",
        );
        assert_eq!(l.audio, langs(&["en"]));
        let l = detect(
            "Frieren (Sousou no Frieren) - S01 (YT WEB-DL 720p VP9 Opus) (Muse/Telesuccess Filipino English dub)",
        );
        assert_eq!(l.audio, langs(&["en"]));
    }

    #[test]
    fn spanish_subs_are_not_a_dub() {
        let l = detect(
            "[Kakumei Subs] Sousou no Frieren - 08 [Web 1080p][HEVC 10bit][Sub. Español Latino]",
        );
        assert_eq!(l.subs, langs(&["es", "es-419"]));
        assert!(l.audio.is_empty() && l.unspecified.is_empty());
        let l = detect("[DantalianSubs] Sousou no Frieren - S02E10 [1080p HEVC] (Sub. Español)");
        assert_eq!(l.subs, langs(&["es"]));
    }

    #[test]
    fn audio_run_and_castellano_dub() {
        let l = detect("Kenyuu Densetsu Yaiba 1993 Audio Latino DVDRIP");
        assert_eq!(l.audio, langs(&["es-419"]));
        let l = detect(
            "[MLU-R] Onimai (AMC Anime) [ES-ES] | Onii-chan wa Oshimai! | Doblaje / Dub - Spanish / Español / Castellano",
        );
        assert_eq!(l.audio, langs(&["es", "es-ES"]));
        assert_eq!(l.unspecified, langs(&["es-ES"]));
    }

    #[test]
    fn subtitle_header_opens_a_run_across_brackets() {
        let l = detect(
            "[Erai-raws] Sousou no Frieren - 01 ~ 28 [1080p][BATCH][Multiple Subtitle] [ENG][POR-BR][SPA-LA][SPA][ARA][FRE][GER][ITA][RUS]",
        );
        assert_eq!(
            l.subs,
            langs(&["en", "pt", "es-419", "es", "ar", "fr", "de", "it", "ru"])
        );
        assert!(l.multi_subs && l.audio.is_empty());
    }

    #[test]
    fn languages_before_a_header_stay_unspecified() {
        let l = detect(
            "Frieren - Oltre la Fine del Viaggio (2023) [BluRay.1080p.x265.FLAC.ITA.JPN.Subs.Ita.Eng.Jpn] [42.6GB] [stress]",
        );
        assert_eq!(l.subs, langs(&["it", "en", "ja"]));
        assert_eq!(l.unspecified, langs(&["it", "ja"]));
    }

    #[test]
    fn bare_codes_and_flags() {
        let l = detect("Frieren Beyond Journeys End S02 1080p BD Remux FLAC [JAP/ENG/SPA]- AF");
        assert_eq!(l.unspecified, langs(&["ja", "en", "es"]));
        let l = detect("Sousou.No.Frieren.S02.MULTi.1080p.BluRay.x265-KAF");
        assert!(l.multi_audio && l.audio.is_empty());
        let l = detect(
            "[T3KASHi] Frieren Beyond Journeys End S02 MULTi 1080p CR WEBRiP AAC 2.0 x.265 (Sousou no Frieren, VF, VOSTFR)",
        );
        assert_eq!((l.audio, l.subs), (langs(&["fr"]), langs(&["fr"])));
        let l = detect(
            "[Erai-raws] Sousou no Frieren 2nd Season - 10 [1080p CR WEB-DL AVC AAC][MultiSub][5A357DEE]",
        );
        assert!(l.multi_subs && !l.multi_audio);
        let l =
            detect("[Salieri] Frieren - Beyond Journey's End S2 - BD (1080p) (HDR) [Dual Audio]");
        assert!(l.dual_audio && l.audio.is_empty());
    }

    #[test]
    fn a_run_does_not_take_title_case_codes_from_the_next_group() {
        let l = detect(
            "[DFLA] New Doraemon 820 – ¡Vamos a París! [Sub Español] [Jap-Esp] [WEB-DL] [1080p]",
        );
        assert_eq!(l.subs, langs(&["es"]));
    }

    #[test]
    fn group_and_title_words_are_not_languages() {
        let l = detect("[SubsPlease] Sousou no Frieren - 10 (1080p) [ABCD1234].mkv");
        assert!(l.is_empty());
        let l = detect("[Kakumei Subs] Spa Day - 01 [1080p]");
        assert!(l.is_empty());
    }
}
