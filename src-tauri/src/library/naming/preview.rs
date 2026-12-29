//! `library_names_preview`: how files of this library would be called.

use super::*;
use crate::library::layout::{base_of, ext_of, is_main};
use crate::parse::parse;

/// One line for each kind.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct NamePreview {
    pub kind: Named,
    /// Under the folder of the library.
    pub paths: Vec<String>,
    /// Why it cannot be used.
    pub error: Option<Wrong>,
}

/// The newest files are enough to find a long title and an odd number.
const NEWEST: i64 = 4000;

/// A file to show a template with.
#[derive(Debug, Clone)]
struct Sample {
    kind: Named,
    title: String,
    year: Option<i64>,
    season: u32,
    unit: UnitRef,
    unit_title: Option<String>,
    group: Option<String>,
    res: Option<String>,
    ext: String,
}

/// `library_names_preview`. `hide18`: adult series are no example.
pub(in crate::library) async fn preview(
    db: &Db,
    names: &LibraryNames,
    hide18: bool,
) -> Result<Vec<NamePreview>, IpcError> {
    let known = samples(db, hide18).await?;
    Ok(Named::ALL
        .into_iter()
        .map(|kind| {
            let text = text_of(names, kind);
            let shown = match parts_of(text) {
                Ok(parts) if fits(text) => {
                    let ours = Template::ours(text_of(&LibraryNames::default(), kind));
                    let template = Template {
                        standard: ours.parts == parts,
                        parts,
                    };
                    let picked = pick(known.iter().filter(|sample| sample.kind == kind));
                    let own = [example(kind)];
                    let shown = if picked.is_empty() { &own[..] } else { &picked };
                    shown
                        .iter()
                        .map(|sample| sample.called(&template))
                        .collect()
                }
                _ => Vec::new(),
            };
            NamePreview {
                kind,
                paths: shown,
                error: Names::check(kind, text).err(),
            }
        })
        .collect())
}

impl Sample {
    fn called(&self, template: &Template) -> String {
        let title = clean(&self.title);
        let facts = Facts {
            title: cut(&title, MAX_FOLDER),
            year: self.year,
            season: self.season,
            unit: (self.kind != Named::Film).then_some(&self.unit),
            unit_title: self.unit_title.as_deref(),
            group: self.group.as_deref(),
            res: self.res.as_deref(),
        };
        // The folder of the library is not shown, and it needs room as well.
        let path = template.fitted(&facts, self.ext.len() + 1, USUAL_ROOT);
        format!("{}.{}", path.join("/"), self.ext)
    }

    /// Its number is not a plain one.
    fn odd(&self) -> bool {
        self.unit.to.is_some() || self.unit.number.fract() != 0.0
    }
}

/// About as long as `C:\Users\someone\Videos\Enten`.
const USUAL_ROOT: usize = 40;

/// The newest, an odd number, the longest title, one without a group, and then other series: three at most.
fn pick<'a>(samples: impl Iterator<Item = &'a Sample>) -> Vec<Sample> {
    let all: Vec<&Sample> = samples.collect();
    let long = all
        .iter()
        .filter(|sample| sample.title.chars().count() > 30)
        .max_by_key(|sample| sample.title.chars().count());
    let odd = all.iter().find(|sample| sample.odd());
    let bare = all.iter().find(|sample| sample.group.is_none());
    let mut picked: Vec<&Sample> = Vec::new();
    let same = |one: &Sample, other: &Sample| std::ptr::eq(one, other);
    for sample in [all.first(), odd, long, bare].into_iter().flatten() {
        if picked.len() < 3 && !picked.iter().any(|one| same(one, sample)) {
            picked.push(sample);
        }
    }
    for sample in &all {
        if picked.len() < 3 && !picked.iter().any(|one| one.title == sample.title) {
            picked.push(sample);
        }
    }
    picked.into_iter().cloned().collect()
}

/// For a library that has none of its kind yet.
fn example(kind: Named) -> Sample {
    let of = |kind, number, volume| UnitRef {
        kind,
        number,
        to: None,
        volume,
    };
    let anime = |title: &str, year, unit| Sample {
        kind,
        title: title.into(),
        year: Some(year),
        season: 1,
        unit,
        unit_title: None,
        group: Some("SubGroup".into()),
        res: Some("1080p".into()),
        ext: "mkv".into(),
    };
    let manga = |title: &str, year, unit| Sample {
        group: None,
        res: None,
        ext: "cbz".into(),
        ..anime(title, year, unit)
    };
    match kind {
        Named::Episode => Sample {
            unit_title: Some("The Journey's End".into()),
            ..anime("Frieren", 2023, of(UnitKind::Episode, 1.0, None))
        },
        Named::Film => anime("A Silent Voice", 2016, of(UnitKind::Episode, 1.0, None)),
        Named::Volume => manga("Berserk", 1989, of(UnitKind::Volume, 7.0, None)),
        Named::Chapter => manga(
            "Witch Hat Atelier",
            2016,
            of(UnitKind::Chapter, 12.5, Some(3)),
        ),
    }
}

async fn samples(db: &Db, hide18: bool) -> Result<Vec<Sample>, IpcError> {
    type Row = (
        String,
        String,
        String,
        Option<i64>,
        bool,
        String,
        f64,
        Option<f64>,
        Option<i64>,
        Option<String>,
        Option<String>,
        Option<String>,
    );
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT f.path, s.mode, COALESCE(NULLIF(s.title_english, ''), s.title_romaji), s.season_year, \
           COALESCE(s.total_units = 1 OR s.total_units IS NULL AND s.format IN ('MOVIE', 'ONE_SHOT'), 0), \
           u.kind, u.number, f.unit_to, u.volume, u.title, json_extract(f.quality, '$.group'), json_extract(f.quality, '$.res') \
         FROM files f JOIN units u ON u.id = f.unit_id JOIN series s ON s.id = f.series_id \
         WHERE f.missing_at IS NULL AND f.superseded_by IS NULL \
           AND NOT (?1 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY f.id DESC LIMIT ?2",
    )
    .bind(hide18)
    .bind(NEWEST)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(
            |(
                path,
                mode,
                title,
                year,
                single,
                kind,
                number,
                to,
                volume,
                unit_title,
                group,
                res,
            )| {
                let mode = if mode == "manga" {
                    Mode::Manga
                } else {
                    Mode::Anime
                };
                let (kind, unit) = match kind.as_str() {
                    "episode" if single => (Named::Film, UnitKind::Episode),
                    "episode" => (Named::Episode, UnitKind::Episode),
                    "volume" => (Named::Volume, UnitKind::Volume),
                    "chapter" => (Named::Chapter, UnitKind::Chapter),
                    _ => return None,
                };
                let said = parse(base_of(&path), mode).season;
                let season = said.or_else(|| parse(&title, mode).season);
                is_main(mode, &path).then(|| Sample {
                    kind,
                    title,
                    year,
                    season: season.unwrap_or(1),
                    unit: UnitRef {
                        kind: unit,
                        number,
                        to,
                        volume,
                    },
                    unit_title,
                    group,
                    res,
                    ext: ext_of(&path),
                })
            },
        )
        .collect())
}
