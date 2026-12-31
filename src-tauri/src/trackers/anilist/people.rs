//! What AniList knows of the people behind a series (F149): the credits of a series, and the profile of a studio, a staff
//! member, a voice actor or a character. No picture is asked for: Enten shows no portraits.

use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{AniEdges, AniList, MEDIA_FIELDS, media_type, unexpected};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::media::Media;

/// Series asked about in one request. AniList answers ten in under a second.
pub const CREDITS_AT_ONCE: usize = 8;
const NAME: &str = "id name { full native }";

/// A studio has one name, everyone else has two.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct AniName {
    pub full: Option<String>,
    pub native: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniWho {
    pub id: i64,
    #[serde(default)]
    pub name: AniName,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniStudioName {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AniStudioCredit {
    #[serde(default)]
    pub is_main: bool,
    pub node: Option<AniStudioName>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniStaffCredit {
    pub role: Option<String>,
    pub node: Option<AniWho>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AniCharacterCredit {
    /// `MAIN`, `SUPPORTING` or `BACKGROUND`.
    pub role: Option<String>,
    pub node: Option<AniWho>,
    pub voice_actors: Option<Vec<Option<AniWho>>>,
}

/// The credits of one series.
#[derive(Debug, Clone, Deserialize)]
pub struct AniCredits {
    pub id: i64,
    pub studios: Option<AniEdges<AniStudioCredit>>,
    pub staff: Option<AniEdges<AniStaffCredit>>,
    pub characters: Option<AniEdges<AniCharacterCredit>>,
}

/// Whose profile is asked for. AniList has three kinds; a voice actor is a staff member seen through the characters.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Profile {
    Studio,
    Staff,
    Voice,
    Character,
}

/// One work of a person, with the part they had in it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AniWork {
    pub role: String,
    pub character: Option<String>,
    pub media: Media,
}

#[derive(Debug, Clone, Default)]
pub struct AniProfile {
    pub name: Option<String>,
    pub native: Option<String>,
    pub description: Option<String>,
    /// The newest and the best known, each once.
    pub works: Vec<AniWork>,
}

#[derive(Deserialize)]
struct Envelope<T> {
    data: Option<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Pages {
    page: Option<CreditsPage>,
}

#[derive(Deserialize)]
struct CreditsPage {
    #[serde(default)]
    media: Vec<AniCredits>,
}

#[derive(Deserialize)]
struct Answer {
    found: Option<Found>,
}

#[derive(Deserialize)]
struct Found {
    name: FoundName,
    description: Option<String>,
    newest: Option<AniEdges<WorkEdge>>,
    known: Option<AniEdges<WorkEdge>>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum FoundName {
    One(String),
    Two(AniName),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkEdge {
    role: Option<String>,
    is_main_studio: Option<bool>,
    characters: Option<Vec<Option<CharacterName>>>,
    node: Option<Media>,
}

#[derive(Deserialize)]
struct CharacterName {
    name: Option<AniName>,
}

fn credits_query(mode: Mode) -> String {
    let voices = match mode {
        Mode::Anime => format!("voiceActors(language: JAPANESE) {{ {NAME} }}"),
        Mode::Manga => String::new(),
    };
    format!(
        "query ($ids: [Int], $type: MediaType) {{ Page(perPage: {CREDITS_AT_ONCE}) {{ media(id_in: $ids, type: $type) {{ id \
         studios {{ edges {{ isMain node {{ id name }} }} }} \
         staff(sort: RELEVANCE, perPage: 25) {{ edges {{ role node {{ {NAME} }} }} }} \
         characters(sort: [ROLE, RELEVANCE], perPage: 25) {{ edges {{ role node {{ {NAME} }} {voices} }} }} }} }} }}"
    )
}

fn credits_of(text: &str) -> Result<Vec<AniCredits>, IpcError> {
    let envelope: Envelope<Pages> = serde_json::from_str(text).map_err(unexpected)?;
    Ok(envelope
        .data
        .and_then(|data| data.page)
        .map(|page| page.media)
        .unwrap_or_default())
}

fn profile_query(of: Profile) -> String {
    const ABOUT: &str = "name { full native } description(asHtml: false)";
    let (what, about, list, args, edge) = match of {
        Profile::Studio => ("Studio", "name", "media", "", "isMainStudio"),
        Profile::Staff => (
            "Staff",
            ABOUT,
            "staffMedia",
            "type: $type, ",
            "role: staffRole",
        ),
        // Only anime has voices, so AniList has no type to ask for here.
        Profile::Voice => (
            "Staff",
            ABOUT,
            "characterMedia",
            "",
            "role: characterRole characters { name { full } }",
        ),
        Profile::Character => (
            "Character",
            ABOUT,
            "media",
            "type: $type, ",
            "role: characterRole",
        ),
    };
    let works = |alias: &str, sort: &str| {
        format!(
            "{alias}: {list}({args}sort: {sort}, perPage: 25) {{ edges {{ {edge} node {{ {MEDIA_FIELDS} startDate {{ year month day }} }} }} }}"
        )
    };
    let variables = if args.is_empty() {
        "$id: Int"
    } else {
        "$id: Int, $type: MediaType"
    };
    format!(
        "query ({variables}) {{ found: {what}(id: $id) {{ {about} {} {} }} }}",
        works("newest", "START_DATE_DESC"),
        works("known", "POPULARITY_DESC")
    )
}

fn profile_of(text: &str) -> Result<Option<AniProfile>, IpcError> {
    let envelope: Envelope<Answer> = serde_json::from_str(text).map_err(unexpected)?;
    let Some(found) = envelope.data.and_then(|data| data.found) else {
        return Ok(None);
    };
    let (name, native) = match found.name {
        FoundName::One(name) => (Some(name), None),
        FoundName::Two(name) => (name.full, name.native),
    };
    let mut works: Vec<AniWork> = Vec::new();
    for edge in [found.newest, found.known]
        .into_iter()
        .flatten()
        .flat_map(|list| list.edges.unwrap_or_default())
        .flatten()
    {
        let Some(mut media) = edge.node else { continue };
        // Manga has no season, and so no season's year.
        media.season_year = media
            .season_year
            .or_else(|| Some(i64::from(media.start_date?.year?)));
        let role = edge.role.unwrap_or_else(|| {
            let main = edge.is_main_studio.unwrap_or(false);
            if main { "Animation" } else { "Production" }.into()
        });
        let names: Vec<String> = edge
            .characters
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|one| one.name?.full)
            .collect();
        let work = AniWork {
            role,
            character: (!names.is_empty()).then(|| names.join(", ")),
            media,
        };
        if !works.contains(&work) {
            works.push(work);
        }
    }
    Ok(Some(AniProfile {
        name,
        native,
        description: found.description,
        works,
    }))
}

impl AniList {
    /// The credits of up to [`CREDITS_AT_ONCE`] series of `mode`. One AniList does not have is not in the answer.
    pub async fn credits(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<AniCredits>, IpcError> {
        let body = json!({ "query": credits_query(mode), "variables": { "ids": ids, "type": media_type(mode) } });
        credits_of(&self.post(client, body).await?)
    }

    /// The profile of a studio, a person or a character, with their work in `mode` only.
    pub async fn profile(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        of: Profile,
        id: i64,
    ) -> Result<Option<AniProfile>, IpcError> {
        let body = json!({ "query": profile_query(of), "variables": { "id": id, "type": media_type(mode) } });
        profile_of(&self.post(client, body).await?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_credits_of_a_series() {
        let raw = r##"{"data":{"Page":{"media":[{"id":7,
            "studios":{"edges":[{"isMain":true,"node":{"id":11,"name":"MADHOUSE"}}]},
            "staff":{"edges":[{"role":"Director","node":{"id":1,"name":{"full":"Keiichirou Saitou","native":"斎藤圭一郎"}}},null]},
            "characters":{"edges":[{"role":"MAIN","node":{"id":2,"name":{"full":"Frieren","native":null}},
                "voiceActors":[{"id":3,"name":{"full":"Atsumi Tanezaki","native":"種﨑敦美"}}]}]}}]}}}"##;
        let found = credits_of(raw).unwrap().remove(0);
        let studio = found.studios.unwrap().edges.unwrap().remove(0).unwrap();
        assert!(studio.is_main);
        let one = found.characters.unwrap().edges.unwrap().remove(0).unwrap();
        assert_eq!(one.voice_actors.unwrap()[0].as_ref().unwrap().id, 3);
        assert!(credits_query(Mode::Anime).contains("voiceActors"));
        assert!(!credits_query(Mode::Manga).contains("voiceActors"));
    }

    #[test]
    fn reads_a_profile_with_each_work_once() {
        let raw = r##"{"data":{"found":{"name":{"full":"A","native":"あ"},"description":"Hi",
            "newest":{"edges":[{"role":"MAIN","characters":[{"name":{"full":"X"}},null],"node":{"id":8,"title":{"romaji":"B"},"startDate":{"year":2019}}}]},
            "known":{"edges":[{"role":"MAIN","characters":[{"name":{"full":"X"}}],"node":{"id":8,"title":{"romaji":"B"},"startDate":{"year":2019}}}]}}}}"##;
        let found = profile_of(raw).unwrap().unwrap();
        assert_eq!(found.native.as_deref(), Some("あ"));
        assert_eq!(found.works.len(), 1);
        assert_eq!(found.works[0].character.as_deref(), Some("X"));
        assert_eq!(found.works[0].media.season_year, Some(2019));

        let studio = r##"{"data":{"found":{"name":"MAPPA","newest":{"edges":[{"isMainStudio":false,"node":{"id":8}}]},"known":null}}}"##;
        let found = profile_of(studio).unwrap().unwrap();
        assert_eq!(found.name.as_deref(), Some("MAPPA"));
        assert_eq!(found.works[0].role, "Production");
        assert!(profile_of(r#"{"data":{"found":null}}"#).unwrap().is_none());
    }

    #[test]
    fn no_picture_of_anyone_is_asked_for() {
        for of in [
            Profile::Studio,
            Profile::Staff,
            Profile::Voice,
            Profile::Character,
        ] {
            assert!(!profile_query(of).contains(" image"));
        }
        assert!(!credits_query(Mode::Anime).contains("image"));
    }
}
