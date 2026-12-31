//! *Local*: nobody outside is asked, not for a series and not for a picture. What Enten knows comes from the user's files,
//! from what their sources list, and from what they changed by hand.
//!
//! As a [`MetadataProvider`] it has no answers, and it never touches the HTTP client. What it does have is in the database:
//! the series that are known, and new ones named after the files (`series/local.rs`).

use super::media::{Media, MediaDetail, MediaFacts, Season};
use super::{Answers, MetadataProvider, SeriesRef, Told};
use crate::series::Form;
use crate::settings::Mode;

#[derive(Default)]
pub struct Local(Answers);

/// Nothing, at once.
fn nothing<'a, T: Default + Send + 'a>() -> Told<'a, T> {
    Box::pin(std::future::ready(Ok(T::default())))
}

type Client = reqwest::Client;

impl MetadataProvider for Local {
    fn answers(&self) -> &Answers {
        &self.0
    }

    fn look<'a>(&'a self, _: &'a Client, _: Form, _: &'a str, _: usize) -> Told<'a, Vec<Media>> {
        nothing()
    }

    fn by_ids<'a>(&'a self, _: &'a Client, _: Mode, _: &'a [i64]) -> Told<'a, Vec<Media>> {
        nothing()
    }

    fn by_mal_ids<'a>(&'a self, _: &'a Client, _: Mode, _: &'a [i64]) -> Told<'a, Vec<Media>> {
        nothing()
    }

    fn id_for<'a>(&'a self, _: &'a Client, _: Mode, _: &'a SeriesRef) -> Told<'a, Option<i64>> {
        nothing()
    }

    fn detail<'a>(&'a self, _: &'a Client, _: Mode, _: i64) -> Told<'a, Option<MediaDetail>> {
        nothing()
    }

    fn facts<'a>(&'a self, _: &'a Client, _: Mode, _: &'a [i64]) -> Told<'a, Vec<MediaFacts>> {
        nothing()
    }

    fn by_genre<'a>(
        &'a self,
        _: &'a Client,
        _: Mode,
        _: &'a [&'a str],
    ) -> Told<'a, Vec<(String, Vec<Media>)>> {
        nothing()
    }

    fn season<'a>(&'a self, _: &'a Client, _: Mode, _: Season, _: i32) -> Told<'a, Vec<Media>> {
        nothing()
    }
}
