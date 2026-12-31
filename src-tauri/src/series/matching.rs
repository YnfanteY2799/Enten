//! How sure Enten is that a typed title means an AniList entry (F2). Pure functions, so the thresholds can be tested.

use super::Form;
use super::anilist::AniMedia;
use crate::parse::normalize_title;

/// At or above this a match links by itself; below it the banner asks "Pick series".
pub const AUTO_LINK: f64 = 0.85;
/// Below this Enten does not offer a series at all: the query is a group, a quality or something AniList does not know.
pub const OFFER: f64 = 0.5;
/// AniList's own first result gets this much benefit of the doubt, when it already looks close
/// and the typed words cover at least half of that title ("frieren" for "Sousou no Frieren", not "journey" for "Frieren: Beyond Journey's End").
const FIRST_BONUS: f64 = 0.08;
const FIRST_BONUS_FROM: f64 = 0.7;
const FIRST_BONUS_COVER: f64 = 0.5;

/// Words that carry no title on their own.
const QUIET: [&str; 6] = ["the", "a", "an", "no", "of", "to"];

fn words(text: &str) -> Vec<&str> {
    let all: Vec<&str> = text.split_whitespace().collect();
    let kept: Vec<&str> = all
        .iter()
        .copied()
        .filter(|word| !QUIET.contains(word))
        .collect();
    if kept.is_empty() { all } else { kept }
}

fn same_word(a: &str, b: &str) -> bool {
    // "kaiju" finds "kaijuu"; short words must match whole, or "a" would find everything.
    a == b
        || (a.chars().count() >= 4
            && b.chars().count() >= 4
            && (a.starts_with(b) || b.starts_with(a)))
}

/// Typed words found in the title, weighted toward the typed side so a short query for a long title still scores well,
/// and the share of the title's words the query used.
fn word_score(query: &[&str], title: &[&str]) -> (f64, f64) {
    if query.is_empty() || title.is_empty() {
        return (0.0, 0.0);
    }
    let found = query
        .iter()
        .filter(|q| title.iter().any(|t| same_word(q, t)))
        .count() as f64;
    let used = title
        .iter()
        .filter(|t| query.iter().any(|q| same_word(q, t)))
        .count() as f64
        / title.len() as f64;
    (0.75 * (found / query.len() as f64) + 0.25 * used, used)
}

/// Sørensen–Dice over letter pairs with the spaces taken out, so "dandadan" meets "dan da dan".
fn pair_score(a: &str, b: &str) -> f64 {
    let pairs = |s: &str| -> Vec<(char, char)> {
        let chars: Vec<char> = s.chars().filter(|c| !c.is_whitespace()).collect();
        chars.windows(2).map(|w| (w[0], w[1])).collect()
    };
    let (left, mut right) = (pairs(a), pairs(b));
    if left.is_empty() || right.is_empty() {
        return if a.replace(' ', "") == b.replace(' ', "") && !a.is_empty() {
            1.0
        } else {
            0.0
        };
    }
    let total = (left.len() + right.len()) as f64;
    let mut shared = 0.0;
    for pair in left {
        if let Some(at) = right.iter().position(|p| *p == pair) {
            right.swap_remove(at);
            shared += 1.0;
        }
    }
    2.0 * shared / total
}

/// How well a normalized query matches one normalized title, 0 to 1, and how much of the title it covers.
pub fn similarity(query: &str, title: &str) -> (f64, f64) {
    if query.is_empty() || title.is_empty() {
        return (0.0, 0.0);
    }
    if query == title {
        return (1.0, 1.0);
    }
    let pairs = pair_score(query, title);
    let (by_words, covered) = word_score(&words(query), &words(title));
    if pairs >= by_words {
        (pairs, pairs)
    } else {
        (by_words, covered)
    }
}

/// AniList's candidates with Enten's confidence in each, best first. `query` is already normalized.
pub fn rank(query: &str, media: &[AniMedia]) -> Vec<(AniMedia, f64)> {
    let mut ranked: Vec<(AniMedia, f64)> = media
        .iter()
        .enumerate()
        .map(|(index, entry)| {
            let (best, covered) = entry
                .titles()
                .map(|title| similarity(query, &normalize_title(title)))
                .fold(
                    (0.0_f64, 0.0_f64),
                    |top, next| if next.0 > top.0 { next } else { top },
                );
            let close = best >= FIRST_BONUS_FROM && covered >= FIRST_BONUS_COVER;
            let bonus = if index == 0 && close {
                FIRST_BONUS
            } else {
                0.0
            };
            (
                entry.clone(),
                ((best + bonus).min(1.0) * 100.0).round() / 100.0,
            )
        })
        .collect();
    // "Trigun" is also a prototype that AniList lists first. Stable: with nothing between them, AniList's order.
    ranked.sort_by(|a, b| {
        b.1.total_cmp(&a.1)
            .then_with(|| b.0.popularity.cmp(&a.0.popularity))
    });
    ranked
}

/// [`rank`], with what is of the form asked for before what is not, when they fit as well.
pub fn rank_as(form: Form, query: &str, media: &[AniMedia]) -> Vec<(AniMedia, f64)> {
    let (own, others): (Vec<_>, Vec<_>) = media.iter().cloned().partition(|one| form.fits(one));
    let mut ranked = rank(query, &own);
    ranked.extend(rank(query, &others));
    ranked.sort_by(|a, b| b.1.total_cmp(&a.1));
    ranked
}

/// The one a file is of, when that is sure. `is_right`: says no to the ones it cannot be.
pub fn sure(
    form: Form,
    query: &str,
    media: &[AniMedia],
    is_right: impl Fn(&AniMedia) -> bool,
) -> Option<AniMedia> {
    let (own, others): (Vec<_>, Vec<_>) = media.iter().cloned().partition(|one| form.fits(one));
    let (best, confidence) = rank(query, &own)
        .into_iter()
        .find(|(one, _)| is_right(one))?;
    let close = |one: &AniMedia| {
        let titles = one.titles();
        let all = titles.map(|title| similarity(query, &normalize_title(title)).0);
        all.fold(0.0, f64::max)
    };
    // A manga called like the file and a novel called nearly like it: the user knows.
    let own = close(&best);
    let other_is_closer = others
        .iter()
        .filter(|one| is_right(one))
        .any(|one| close(one) > own);
    (confidence >= AUTO_LINK && !other_is_closer).then_some(best)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::series::anilist::AniTitle;

    fn media(id: i64, romaji: &str, english: Option<&str>, synonyms: &[&str]) -> AniMedia {
        AniMedia {
            id,
            title: AniTitle {
                romaji: Some(romaji.into()),
                english: english.map(Into::into),
                native: None,
            },
            synonyms: synonyms.iter().map(|s| (*s).to_string()).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn a_short_title_links_to_the_first_close_result() {
        let found = [
            media(
                1,
                "Sousou no Frieren",
                Some("Frieren: Beyond Journey's End"),
                &["Frieren at the Funeral"],
            ),
            media(2, "Sousou no Frieren 2nd Season", None, &[]),
        ];
        let ranked = rank(&normalize_title("frieren"), &found);
        assert_eq!(ranked[0].0.id, 1);
        assert!(ranked[0].1 >= AUTO_LINK, "{}", ranked[0].1);
    }

    #[test]
    fn of_two_with_the_same_title_the_more_read_one_goes_first() {
        let read_by = |media: AniMedia, popularity: i64| AniMedia {
            popularity: Some(popularity),
            ..media
        };
        let found = [
            read_by(media(1, "Bio Luminescence", None, &["Mushishi"]), 657),
            read_by(media(2, "Mushishi", None, &[]), 3),
            read_by(media(3, "Mushishi", Some("Mushishi"), &[]), 30_226),
            read_by(media(4, "Mushishi Gaitanshuu", None, &[]), 90_000),
        ];
        let ids: Vec<i64> = rank("mushishi", &found)
            .iter()
            .map(|one| one.0.id)
            .collect();
        assert_eq!(ids, [3, 1, 2, 4]);
    }

    #[test]
    fn a_novel_and_its_manga_are_told_apart() {
        let as_novel = |media: AniMedia| AniMedia {
            format: Some("NOVEL".into()),
            ..media
        };
        let novel = as_novel(media(
            1,
            "Kusuriya no Hitorigoto",
            Some("The Apothecary Diaries"),
            &[],
        ));
        let manga = AniMedia {
            popularity: Some(9),
            ..media(
                2,
                "Kusuriya no Hitorigoto",
                Some("The Apothecary Diaries"),
                &[],
            )
        };
        let both = [novel.clone(), manga.clone()];
        let key = normalize_title("The Apothecary Diaries");
        let sure_id =
            |form, media: &[AniMedia]| sure(form, &key, media, |_| true).map(|one| one.id);
        assert_eq!(sure_id(Form::Novel, &both), Some(1));
        assert_eq!(sure_id(Form::Manga, &both), Some(2));
        // Only the other kind: nobody can be sure, and it is still what is offered first.
        assert_eq!(sure_id(Form::Novel, &both[1..]), None);
        assert_eq!(sure_id(Form::Manga, &both[..1]), None);
        assert_eq!(rank_as(Form::Novel, &key, &both[1..])[0].0.id, 2);
        assert_eq!(rank_as(Form::Novel, &key, &both)[0].0.id, 1);
        assert_eq!(rank_as(Form::Manga, &key, &both)[0].0.id, 2);
        // A novel that is only called nearly like it.
        let prequel = as_novel(media(3, "The Apothecary Diaries: Prelude", None, &[]));
        assert_eq!(sure_id(Form::Novel, &[manga, prequel]), None);
    }

    #[test]
    fn spacing_does_not_matter() {
        let ranked = rank(
            &normalize_title("dandadan"),
            &[media(3, "Dandadan", Some("Dan Da Dan"), &[])],
        );
        assert_eq!(ranked[0].1, 1.0);
    }

    #[test]
    fn a_shortened_word_still_finds_its_title() {
        let ranked = rank(
            &normalize_title("kaiju no 8"),
            &[media(4, "Kaijuu 8-gou", Some("Kaiju No. 8"), &[])],
        );
        assert!(ranked[0].1 >= AUTO_LINK, "{}", ranked[0].1);
    }

    #[test]
    fn a_group_name_is_not_offered_as_a_series() {
        let ranked = rank(
            &normalize_title("subsplease"),
            &[media(5, "Sakamoto Days", None, &[])],
        );
        assert!(ranked[0].1 < OFFER, "{}", ranked[0].1);
    }

    #[test]
    fn one_word_of_a_long_title_asks_instead_of_linking() {
        let ranked = rank(
            &normalize_title("journey"),
            &[media(
                6,
                "Sousou no Frieren",
                Some("Frieren: Beyond Journey's End"),
                &[],
            )],
        );
        assert!(
            ranked[0].1 >= OFFER && ranked[0].1 < AUTO_LINK,
            "{}",
            ranked[0].1
        );
    }
}
