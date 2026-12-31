//! The way to one tracker: its pace, its rest, and what went wrong in words.
//!
//! It takes the HTTP client of the sources on every call, so the F100 proxy applies here too.

use std::time::{Duration, Instant};

use parking_lot::Mutex;
use reqwest::StatusCode;

use super::Provider;
use crate::error::IpcError;

const TIMEOUT: Duration = Duration::from_secs(12);
/// A tracker that asked Enten to slow down is left alone for this long.
const REST: Duration = Duration::from_secs(60);

pub struct Line {
    provider: Provider,
    spacing: Duration,
    next_ok: tokio::sync::Mutex<Option<Instant>>,
    rests_until: Mutex<Option<Instant>>,
    #[cfg(test)]
    pub(crate) script: Script,
}

/// What tests put in the place of a tracker. No test asks a real one: what has no answer here is a tracker that cannot be reached.
#[cfg(test)]
#[derive(Default)]
pub(crate) struct Script {
    /// The part of the address or of the question an answer is for, and the answer.
    answers: Mutex<Vec<(String, u16, String)>>,
    asked: Mutex<Vec<String>>,
}

#[cfg(test)]
impl Script {
    pub fn answers(&self, to: &str, status: u16, body: &str) {
        self.answers
            .lock()
            .insert(0, (to.into(), status, body.into()));
    }

    /// Every question so far.
    pub fn asked(&self) -> Vec<String> {
        self.asked.lock().clone()
    }
}

impl Line {
    pub fn new(provider: Provider, spacing: Duration) -> Self {
        Self {
            provider,
            spacing,
            next_ok: tokio::sync::Mutex::default(),
            rests_until: Mutex::default(),
            #[cfg(test)]
            script: Script::default(),
        }
    }

    /// `anilist_busy`, `mal_unreachable`, `kitsu_error` …
    pub fn error(&self, what: &str, message: impl Into<String>) -> IpcError {
        IpcError::new(format!("{}_{what}", self.provider.as_str()), message)
    }

    pub fn unexpected(&self, e: &serde_json::Error) -> IpcError {
        let name = self.provider.name();
        self.error("error", format!("{name} sent something unexpected: {e}"))
    }

    pub fn rests(&self) -> bool {
        self.rests_until
            .lock()
            .is_some_and(|until| until > Instant::now())
    }

    /// Waits for its turn: one request every `spacing`.
    async fn wait_turn(&self) {
        // Held across the wait, so two lookups queue instead of both firing.
        let mut next = self.next_ok.lock().await;
        if let Some(at) = *next {
            let now = Instant::now();
            if at > now {
                tokio::time::sleep(at - now).await;
            }
        }
        *next = Some(Instant::now() + self.spacing);
    }

    /// Asks in turn. The status and the text of the answer, whatever they are, but for a tracker that is too busy.
    pub async fn ask(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<(StatusCode, String), IpcError> {
        let busy = || {
            let name = self.provider.name();
            self.error("busy", format!("{name} asked Enten to slow down"))
        };
        if self.rests() {
            return Err(busy());
        }
        let (status, text) = self.send(request).await?;
        if status == StatusCode::TOO_MANY_REQUESTS {
            *self.rests_until.lock() = Some(Instant::now() + REST);
            return Err(busy());
        }
        Ok((status, text))
    }

    /// [`Self::ask`] for an answer that has to be a good one.
    pub async fn text(&self, request: reqwest::RequestBuilder) -> Result<String, IpcError> {
        let (status, text) = self.ask(request).await?;
        if status.is_success() {
            return Ok(text);
        }
        let name = self.provider.name();
        Err(self.error("error", format!("{name} answered {status}")))
    }

    #[cfg(not(test))]
    async fn send(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<(StatusCode, String), IpcError> {
        self.wait_turn().await;
        // Without the address: the title that was searched is in it.
        let gone = |e: reqwest::Error| self.error("unreachable", e.without_url().to_string());
        let response = request.timeout(TIMEOUT).send().await.map_err(gone)?;
        let status = response.status();
        Ok((status, response.text().await.map_err(gone)?))
    }

    #[cfg(test)]
    async fn send(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<(StatusCode, String), IpcError> {
        // The pace has its own test.
        let _ = (TIMEOUT, Self::wait_turn);
        let request = request
            .build()
            .map_err(|e| self.error("error", e.to_string()))?;
        let body = request.body().and_then(|body| body.as_bytes());
        let question = format!(
            "{} {}",
            request.url(),
            String::from_utf8_lossy(body.unwrap_or_default())
        );
        let plain = crate::percent::decode(&question);
        let found = {
            let answers = self.script.answers.lock();
            let found = answers
                .iter()
                .find(|(to, ..)| question.contains(to) || plain.contains(to));
            found.map(|(_, status, body)| (*status, body.clone()))
        };
        self.script.asked.lock().push(question);
        let (status, body) =
            found.ok_or_else(|| self.error("unreachable", "no answer in this test"))?;
        let status =
            StatusCode::from_u16(status).map_err(|e| self.error("error", e.to_string()))?;
        Ok((status, body))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn one_request_at_a_time_and_a_rest_when_it_is_too_much() {
        let line = Line::new(Provider::Kitsu, Duration::from_millis(40));
        let began = Instant::now();
        line.wait_turn().await;
        line.wait_turn().await;
        assert!(line.next_ok.lock().await.unwrap() >= began + Duration::from_millis(40));

        let ask = async || {
            line.text(reqwest::Client::new().get("https://kitsu.example/a"))
                .await
        };
        assert_eq!(ask().await.unwrap_err().code, "kitsu_unreachable");
        line.script.answers("/a", 429, "");
        assert_eq!(ask().await.unwrap_err().code, "kitsu_busy");
        assert!(line.rests());
        // While it rests it is not asked.
        assert_eq!(ask().await.unwrap_err().code, "kitsu_busy");
        assert_eq!(line.script.asked().len(), 2);
    }
}
