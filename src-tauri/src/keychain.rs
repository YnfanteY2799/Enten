use keyring::{Entry, Error};

use crate::error::IpcError;

const SERVICE: &str = "Enten";

/// Stores `secret` in the OS keychain under `ref_id` (`enten:source:<id>:<key>` or `enten:sync:<service>:token`).
pub fn set(ref_id: &str, secret: &str) -> Result<(), IpcError> {
    entry(ref_id)?.set_password(secret).map_err(keychain_error)
}

/// Returns `None` when nothing is stored under `ref_id`.
pub fn get(ref_id: &str) -> Result<Option<String>, IpcError> {
    match entry(ref_id)?.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(keychain_error(e)),
    }
}

/// Deleting a secret that is already gone succeeds, so disconnect flows can call this unconditionally.
pub fn delete(ref_id: &str) -> Result<(), IpcError> {
    match entry(ref_id)?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(keychain_error(e)),
    }
}

fn entry(ref_id: &str) -> Result<Entry, IpcError> {
    Entry::new(SERVICE, ref_id).map_err(keychain_error)
}

/// `BadEncoding` carries the stored bytes, so it gets a fixed message and the secret never reaches the UI or logs.
fn keychain_error(e: Error) -> IpcError {
    let (code, message) = match e {
        Error::NoDefaultStore => (
            "keychain_unavailable",
            "no OS keychain is available on this system".to_string(),
        ),
        Error::BadEncoding(_) => (
            "keychain",
            "the stored secret is not valid UTF-8".to_string(),
        ),
        other => ("keychain", other.to_string()),
    };
    IpcError {
        code: code.into(),
        message,
        details: None,
    }
}
