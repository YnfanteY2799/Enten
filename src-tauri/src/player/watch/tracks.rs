//! Which audio and subtitles play, and how a pick is remembered: by language and name, because the number of a track
//! changes from one file to the next.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrackKind {
    Audio,
    Subs,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Track {
    pub id: i64,
    pub kind: TrackKind,
    pub lang: Option<String>,
    pub title: Option<String>,
    pub selected: bool,
    #[serde(skip)]
    pub forced: bool,
    /// The file it is in, when that is not the video.
    #[serde(skip)]
    pub external: Option<String>,
}

/// As mpv lists it.
#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
struct Listed {
    id: i64,
    #[serde(rename = "type")]
    kind: String,
    lang: Option<String>,
    title: Option<String>,
    #[serde(default)]
    selected: bool,
    #[serde(default)]
    forced: bool,
    external_filename: Option<String>,
}

/// `track-list` of mpv, without video.
pub(super) fn read(list: &str) -> Vec<Track> {
    let listed: Vec<Listed> = serde_json::from_str(list).unwrap_or_default();
    listed
        .into_iter()
        .filter_map(|one| {
            let kind = match one.kind.as_str() {
                "audio" => TrackKind::Audio,
                "sub" => TrackKind::Subs,
                _ => return None,
            };
            Some(Track {
                id: one.id,
                kind,
                lang: one.lang.filter(|lang| !lang.is_empty()),
                title: one.title.filter(|title| !title.is_empty()),
                selected: one.selected,
                forced: one.forced,
                external: one.external_filename,
            })
        })
        .collect()
}

/// The subtitles that are shown, for a second mpv that opens the video with only their file beside it: their number there, and
/// that file. Those in the video come first.
pub(super) fn in_a_copy(tracks: &[Track]) -> (Option<i64>, Option<String>) {
    let subs = || tracks.iter().filter(|track| track.kind == TrackKind::Subs);
    let Some(shown) = subs().find(|track| track.selected) else {
        return (None, None);
    };
    let before = subs().filter(|track| {
        track.external.is_none() || track.external == shown.external && track.id < shown.id
    });
    match &shown.external {
        None => (Some(shown.id), None),
        Some(file) => (Some(before.count() as i64 + 1), Some(file.clone())),
    }
}

/// What was picked last, in `series_prefs` and `opened_videos`.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(default)]
pub(super) struct Pick {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lang: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// No subtitles.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub off: bool,
}

impl Pick {
    /// What is worth remembering of a pick. A track without a language or a name cannot be found again.
    pub fn of(track: Option<&Track>) -> Option<Self> {
        let Some(track) = track else {
            return Some(Self {
                off: true,
                ..Self::default()
            });
        };
        (track.lang.is_some() || track.title.is_some()).then(|| Self {
            lang: track.lang.clone(),
            title: track.title.clone(),
            off: false,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Choice {
    /// What the file itself says.
    Leave,
    Off,
    Track(i64),
}

/// The track to play: the one picked before, else the first language of `prefer` that the file has.
pub(super) fn choose(
    tracks: &[Track],
    kind: TrackKind,
    pick: Option<&Pick>,
    prefer: &[String],
    full: bool,
) -> Choice {
    let tracks: Vec<&Track> = tracks.iter().filter(|track| track.kind == kind).collect();
    if let Some(pick) = pick {
        if pick.off {
            return Choice::Off;
        }
        let named = |track: &&Track| pick.title.is_some() && track.title == pick.title;
        let spoken = pick.lang.as_deref().map(|lang| in_language(&tracks, lang));
        let found = spoken
            .as_ref()
            .and_then(|spoken| {
                spoken
                    .iter()
                    .copied()
                    .find(named)
                    .or_else(|| best(spoken, full))
            })
            .or_else(|| tracks.iter().copied().find(named));
        if let Some(track) = found {
            return Choice::Track(track.id);
        }
    }
    prefer
        .iter()
        .find_map(|lang| best(&in_language(&tracks, lang), full))
        .map_or(Choice::Leave, |track| Choice::Track(track.id))
}

/// The ones in a language, those written exactly like it first (`es-419` before `es`).
fn in_language<'a>(tracks: &[&'a Track], wanted: &str) -> Vec<&'a Track> {
    let mut found: Vec<&Track> = tracks
        .iter()
        .copied()
        .filter(|track| {
            track
                .lang
                .as_deref()
                .is_some_and(|lang| language(lang) == language(wanted))
        })
        .collect();
    found.sort_by_key(|track| {
        !track
            .lang
            .as_deref()
            .is_some_and(|lang| lang.eq_ignore_ascii_case(wanted))
    });
    found
}

/// The first with all the dialogue, or with `full` off the first that only has signs and songs, for those who understand what
/// is spoken. Without such a one, the first.
fn best<'a>(tracks: &[&'a Track], full: bool) -> Option<&'a Track> {
    let partial = |track: &Track| {
        let title = track.title.as_deref().unwrap_or_default().to_lowercase();
        track.forced
            || ["sign", "song", "forced", "commentary"]
                .iter()
                .any(|word| title.contains(word))
    };
    tracks
        .iter()
        .copied()
        .find(|track| partial(track) != full)
        .or_else(|| tracks.first().copied())
}

/// `jpn`, `ja` and `ja-JP` are one language.
pub(crate) fn language(tag: &str) -> String {
    let primary = tag
        .split(['-', '_'])
        .next()
        .unwrap_or_default()
        .to_lowercase();
    let short = match primary.as_str() {
        "jpn" => "ja",
        "eng" => "en",
        "spa" => "es",
        "por" => "pt",
        "fre" | "fra" => "fr",
        "ger" | "deu" => "de",
        "ita" => "it",
        "kor" => "ko",
        "chi" | "zho" | "cmn" => "zh",
        "ara" => "ar",
        "rus" => "ru",
        "pol" => "pl",
        "dut" | "nld" => "nl",
        "tur" => "tr",
        "vie" => "vi",
        "tha" => "th",
        "ind" => "id",
        "cat" => "ca",
        other => other,
    };
    short.to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track(id: i64, lang: &str, title: &str) -> Track {
        let text = |value: &str| (!value.is_empty()).then(|| value.to_owned());
        Track {
            id,
            kind: TrackKind::Subs,
            lang: text(lang),
            title: text(title),
            selected: false,
            forced: false,
            external: None,
        }
    }

    fn pick(tracks: &[Track], pick: Option<&Pick>, prefer: &[&str]) -> Choice {
        let prefer: Vec<String> = prefer.iter().map(|lang| (*lang).to_owned()).collect();
        choose(tracks, TrackKind::Subs, pick, &prefer, true)
    }

    #[test]
    fn the_first_episode_follows_the_settings() {
        let tracks = [
            track(1, "eng", "Signs & Songs"),
            track(2, "eng", "Full"),
            track(3, "spa", ""),
        ];
        assert_eq!(pick(&tracks, None, &["en"]), Choice::Track(2));
        assert_eq!(pick(&tracks, None, &["fr", "es"]), Choice::Track(3));
        assert_eq!(pick(&tracks, None, &["fr"]), Choice::Leave);
        assert_eq!(pick(&tracks[..1], None, &["en"]), Choice::Track(1));
        // Only the signs, for someone who understands the rest.
        let english = ["en".to_owned()];
        let signs = |tracks: &[Track]| choose(tracks, TrackKind::Subs, None, &english, false);
        assert_eq!(signs(&tracks), Choice::Track(1));
        assert_eq!(signs(&tracks[1..]), Choice::Track(2));
    }

    #[test]
    fn the_next_episode_gets_the_same_one_wherever_it_is() {
        let first = [
            track(1, "eng", "Full"),
            track(2, "eng", "Honorifics"),
            track(3, "spa", ""),
        ];
        let kept = Pick::of(Some(&first[1])).unwrap();
        let next = [
            track(1, "spa", ""),
            track(2, "en", "Full"),
            track(3, "en", "Honorifics"),
        ];
        assert_eq!(pick(&next, Some(&kept), &["es"]), Choice::Track(3));
        // Named differently: the language decides. Neither is there: back to the settings.
        let renamed = [track(1, "spa", ""), track(2, "en", "Dialogue")];
        assert_eq!(pick(&renamed, Some(&kept), &["es"]), Choice::Track(2));
        assert_eq!(pick(&renamed[..1], Some(&kept), &["es"]), Choice::Track(1));
        let latin = Pick::of(Some(&track(1, "es-419", ""))).unwrap();
        let both = [track(1, "es", ""), track(2, "es-419", "")];
        assert_eq!(pick(&both, Some(&latin), &[]), Choice::Track(2));
    }

    #[test]
    fn no_subtitles_is_remembered_and_a_track_without_a_name_is_not() {
        let off = Pick::of(None).unwrap();
        assert_eq!(serde_json::to_string(&off).unwrap(), r#"{"off":true}"#);
        assert_eq!(
            pick(&[track(1, "eng", "")], Some(&off), &["en"]),
            Choice::Off
        );
        assert_eq!(Pick::of(Some(&track(1, "", ""))), None);
    }

    #[test]
    fn a_copy_of_the_video_shows_the_same_subtitles() {
        let mut tracks = vec![
            track(1, "eng", "Full"),
            track(2, "spa", ""),
            track(4, "es", "other"),
            track(5, "en", "a"),
            track(6, "es", "b"),
        ];
        tracks[2].external = Some("other.srt".into());
        tracks[3].external = Some("both.mks".into());
        tracks[4].external = Some("both.mks".into());
        assert_eq!(in_a_copy(&tracks), (None, None));
        tracks[1].selected = true;
        assert_eq!(in_a_copy(&tracks), (Some(2), None));
        tracks[1].selected = false;
        tracks[4].selected = true;
        assert_eq!(in_a_copy(&tracks), (Some(4), Some("both.mks".into())));
    }

    #[test]
    fn the_list_of_mpv_is_read() {
        let list = r#"[{"id":1,"type":"video","selected":true},{"id":1,"type":"audio","lang":"jpn","selected":true},
            {"id":2,"type":"sub","lang":"","title":"Full","forced":true}]"#;
        let tracks = read(list);
        assert_eq!(tracks.len(), 2);
        assert!(tracks[0].selected && tracks[0].kind == TrackKind::Audio);
        assert_eq!((tracks[1].lang.as_deref(), tracks[1].forced), (None, true));
        assert!(read("nothing").is_empty());
        let beside =
            read(r#"[{"id":3,"type":"sub","external":true,"external-filename":"C:\\a.srt"}]"#);
        assert_eq!(beside[0].external.as_deref(), Some(r"C:\a.srt"));
    }
}
