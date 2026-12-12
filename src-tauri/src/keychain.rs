#[cfg(not(test))]
use keyring::{Entry, Error};
use tokio::task::JoinError;

use crate::error::IpcError;

#[cfg(not(test))]
const SERVICE: &str = "Enten";

/// Stores `secret` in the OS keychain under `ref_id` (`enten:source:<id>:<key>` or `enten:sync:<service>:token`).
pub async fn set(ref_id: &str, secret: &str) -> Result<(), IpcError> {
    let ref_id = ref_id.to_owned();
    let secret = secret.to_owned();
    spawn(move || set_sync(&ref_id, &secret)).await
}

/// Returns `None` when nothing is stored under `ref_id`.
pub async fn get(ref_id: &str) -> Result<Option<String>, IpcError> {
    let ref_id = ref_id.to_owned();
    spawn(move || get_sync(&ref_id)).await
}

/// Deleting a secret that is already gone succeeds, so disconnect flows can call this unconditionally.
pub async fn delete(ref_id: &str) -> Result<(), IpcError> {
    let ref_id = ref_id.to_owned();
    spawn(move || delete_sync(&ref_id)).await
}

/// Keychain calls block on the OS. `spawn_blocking` keeps them off the async runtime.
async fn spawn<T>(
    work: impl FnOnce() -> Result<T, IpcError> + Send + 'static,
) -> Result<T, IpcError>
where
    T: Send + 'static,
{
    match tokio::task::spawn_blocking(work).await {
        Ok(result) => result,
        Err(error) => Err(join_error(error)),
    }
}

fn set_sync(ref_id: &str, secret: &str) -> Result<(), IpcError> {
    #[cfg(test)]
    {
        test_store()
            .lock()
            .expect("keychain test store")
            .insert(ref_id.to_string(), secret.to_string());
        return Ok(());
    }
    #[cfg(not(test))]
    {
        entry(ref_id)?.set_password(secret).map_err(keychain_error)
    }
}

fn get_sync(ref_id: &str) -> Result<Option<String>, IpcError> {
    #[cfg(test)]
    {
        return Ok(test_store()
            .lock()
            .expect("keychain test store")
            .get(ref_id)
            .cloned());
    }
    #[cfg(not(test))]
    {
        match entry(ref_id)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(keychain_error(error)),
        }
    }
}

fn delete_sync(ref_id: &str) -> Result<(), IpcError> {
    #[cfg(test)]
    {
        test_store()
            .lock()
            .expect("keychain test store")
            .remove(ref_id);
        return Ok(());
    }
    #[cfg(not(test))]
    {
        match entry(ref_id)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(keychain_error(error)),
        }
    }
}

/// `cargo test` has no OS keychain. Production builds keep using the real one.
#[cfg(test)]
fn test_store() -> &'static std::sync::Mutex<std::collections::HashMap<String, String>> {
    static STORE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> =
        std::sync::OnceLock::new();
    STORE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

#[cfg(not(test))]
fn entry(ref_id: &str) -> Result<Entry, IpcError> {
    Entry::new(SERVICE, ref_id).map_err(keychain_error)
}

/// `BadEncoding` carries the stored bytes, so it gets a fixed message and the secret never reaches the UI or logs.
#[cfg(not(test))]
fn keychain_error(error: Error) -> IpcError {
    let (code, message) = match error {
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

fn join_error(error: JoinError) -> IpcError {
    IpcError {
        code: "keychain".into(),
        message: error.to_string(),
        details: None,
    }
}
