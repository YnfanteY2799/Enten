use serde::Serialize;

/// The one error type every command returns. The UI reads `code` and `message`.
#[derive(Debug, Clone, thiserror::Error, Serialize)]
#[serde(rename_all = "camelCase")]
#[error("{message}")]
pub struct IpcError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<serde_json::Value>,
}

impl IpcError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            details: None,
        }
    }
}

/// A failed query, so `?` is enough after one. The backup reports its own as `backup_db`.
impl From<sqlx::Error> for IpcError {
    fn from(e: sqlx::Error) -> Self {
        Self::new("db", e.to_string())
    }
}

/// The same by hand, for code that does not use `?` yet.
pub fn db_err(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("db", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::IpcError;

    #[test]
    fn serialises_to_code_and_message() {
        let err = IpcError {
            code: "low_disk".into(),
            message: "Not enough space".into(),
            details: None,
        };
        let json = serde_json::to_value(&err).expect("IpcError serialises");
        assert_eq!(
            json,
            serde_json::json!({ "code": "low_disk", "message": "Not enough space" })
        );
    }
}
