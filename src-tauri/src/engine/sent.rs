//! How much of each torrent was shared, ever. The session counts from zero each time a torrent starts in it; this adds up
//! what each of those counts grew by, and keeps the total in `torrents.uploaded_bytes`.

use std::collections::HashMap;

use parking_lot::Mutex;

use super::TorrentEngine;
use super::persist;
use super::types::BackendStats;
use crate::db::Db;
use crate::error::IpcError;

struct Sent {
    total: i64,
    /// What `torrents.uploaded_bytes` says.
    written: i64,
    /// The last count the session gave.
    seen: i64,
    /// The user shared it again. A goal it is past already counts from here.
    again: bool,
}

/// The totals by infohash. Not by id: SQLite gives the id of a removed torrent to the next one.
#[derive(Default)]
pub(super) struct SentBook(Mutex<HashMap<String, Sent>>);

impl SentBook {
    /// Adds what the session sent since the last look, and answers with the total. `stored` is what the row says, for
    /// a torrent that is not in the book yet. A count that fell is a new one, from zero.
    ///
    /// Trap: `session` is read inside the lock. Read before it, an older count can come after a newer one, and then looks
    /// like one that began from zero.
    fn note(&self, infohash: &str, stored: i64, session: impl FnOnce() -> i64) -> i64 {
        let mut book = self.0.lock();
        let session = session();
        let sent = book.entry(infohash.to_string()).or_insert(Sent {
            total: stored,
            written: stored,
            seen: 0,
            again: false,
        });
        sent.total += if session < sent.seen {
            session
        } else {
            session - sent.seen
        };
        sent.seen = session;
        sent.total
    }

    /// True once after each time the torrent was shared again.
    pub fn take_again(&self, infohash: &str) -> bool {
        self.0
            .lock()
            .get_mut(infohash)
            .is_some_and(|sent| std::mem::take(&mut sent.again))
    }

    pub fn forget(&self, infohash: &str) {
        self.0.lock().remove(infohash);
    }

    fn set_again(&self, infohash: &str) {
        if let Some(sent) = self.0.lock().get_mut(infohash) {
            sent.again = true;
        }
    }

    fn unwritten(&self) -> Vec<(String, i64)> {
        self.0
            .lock()
            .iter()
            .filter(|(_, sent)| sent.total > sent.written)
            .map(|(infohash, sent)| (infohash.clone(), sent.total))
            .collect()
    }

    fn set_written(&self, totals: &[(String, i64)]) {
        let mut book = self.0.lock();
        for (infohash, total) in totals {
            if let Some(sent) = book.get_mut(infohash) {
                sent.written = sent.written.max(*total);
            }
        }
    }
}

impl TorrentEngine {
    /// The numbers of one torrent now, with everything it ever sent in `uploaded_bytes`. `None` when it is not in the
    /// session.
    pub(super) fn counted_stats(&self, infohash: &str, stored: i64) -> Option<BackendStats> {
        let mut now = None;
        let total = self.sent.note(infohash, stored, || {
            now = self.backend.stats(infohash);
            now.as_ref().map_or(0, |stats| stats.uploaded_bytes)
        });
        now.map(|stats| BackendStats {
            uploaded_bytes: total,
            ..stats
        })
    }

    /// Before a torrent stops or leaves the session, which forgets its count: the total is in its row.
    pub(super) async fn keep_sent(&self, db: &Db, infohash: &str) -> Result<(), IpcError> {
        self.counted_stats(infohash, persist::uploaded(db, infohash).await?);
        self.write_sent(db).await
    }

    /// Before a finished torrent that stopped is shared again.
    pub(super) async fn note_again(&self, db: &Db, infohash: &str) -> Result<(), IpcError> {
        self.keep_sent(db, infohash).await?;
        self.sent.set_again(infohash);
        Ok(())
    }

    pub(super) async fn write_sent(&self, db: &Db) -> Result<(), IpcError> {
        let totals = self.sent.unwritten();
        if totals.is_empty() {
            return Ok(());
        }
        persist::set_uploaded(db, totals.clone()).await?;
        self.sent.set_written(&totals);
        Ok(())
    }

    /// Enten closes: the totals go to disk, with what was sent since the last look.
    pub async fn close(&self, db: &Db) -> Result<(), IpcError> {
        for row in persist::list_active(db).await? {
            self.counted_stats(&row.infohash, row.uploaded_bytes);
        }
        self.write_sent(db).await
    }
}

#[cfg(test)]
mod tests {
    use super::SentBook;

    #[test]
    fn a_total_goes_on_when_the_session_counts_from_zero_again() {
        let book = SentBook::default();
        assert_eq!(book.note("a", 100, || 0), 100);
        assert_eq!(book.note("a", 100, || 30), 130);
        assert_eq!(book.note("a", 100, || 30), 130);
        assert_eq!(book.note("a", 100, || 5), 135);
        assert_eq!(book.note("a", 100, || 9), 139);
        // Another torrent has its own.
        assert_eq!(book.note("b", 0, || 7), 7);
    }

    #[test]
    fn only_what_grew_is_written_again() {
        let book = SentBook::default();
        book.note("a", 100, || 0);
        assert!(book.unwritten().is_empty());
        book.note("a", 100, || 30);
        assert_eq!(book.unwritten(), [("a".to_string(), 130)]);
        book.set_written(&[("a".to_string(), 130)]);
        assert!(book.unwritten().is_empty());
        book.note("a", 100, || 31);
        assert_eq!(book.unwritten(), [("a".to_string(), 131)]);
    }
}
