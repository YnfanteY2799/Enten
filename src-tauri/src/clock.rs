//! The wall clock as a number. A clock set before 1970 reads as 0.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub fn since_epoch() -> Duration {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
}

pub fn now_ms() -> i64 {
    since_epoch().as_millis() as i64
}

pub fn now_secs() -> i64 {
    since_epoch().as_secs() as i64
}
