use librqbit::Magnet;

use crate::error::IpcError;

/// Lower-case hex infohash of a magnet: v1 (`btih`, 40 hex) or v2 (`btmh`, 64 hex).
///
/// ponytail: `Magnet::parse` already accepts `btih` hex **and** base32 and `btmh`
/// v2, and `Id20`/`Id32::as_string` give the canonical lower-case hex we store.
/// Reusing it is the whole validator — no hand-rolled base32 decode.
pub fn infohash_from_magnet(magnet: &str) -> Result<String, IpcError> {
    let parsed = Magnet::parse(&only_hashes(magnet))
        .map_err(|e| IpcError::new("invalid_magnet", e.to_string()))?;
    if let Some(id) = parsed.as_id20() {
        return Ok(id.as_string());
    }
    if let Some(id) = parsed.as_id32() {
        return Ok(id.as_string());
    }
    Err(IpcError::new(
        "invalid_magnet",
        "magnet has neither a v1 (btih) nor v2 (btmh) infohash",
    ))
}

/// The magnet with only its `xt` parts. Search reads the magnets of whole result pages through here, and the
/// parser writes out every file number of a `so=0-99999999999`, which would take all memory.
fn only_hashes(magnet: &str) -> String {
    let Some((head, query)) = magnet.split_once('?') else {
        return magnet.to_string();
    };
    let query = query.split('#').next().unwrap_or_default();
    let hashes: Vec<&str> = query.split('&').filter(|p| p.starts_with("xt=")).collect();
    format!("{head}?{}", hashes.join("&"))
}

/// Rejects anything that is not a usable BitTorrent magnet before an add.
pub fn validate_magnet(magnet: &str) -> Result<(), IpcError> {
    infohash_from_magnet(magnet).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_v1_hex() {
        let m = "magnet:?xt=urn:btih:abcdef0123456789abcdef0123456789abcdef01&dn=x";
        assert_eq!(
            infohash_from_magnet(m).unwrap(),
            "abcdef0123456789abcdef0123456789abcdef01"
        );
        assert!(validate_magnet(m).is_ok());
    }

    #[test]
    fn accepts_v1_base32_and_normalises_to_hex() {
        // Same hash as the hex form below, encoded base32 (32 chars).
        let m = "magnet:?xt=urn:btih:Z7QRDHYSJCA4U4HXGBXTFYUSDFGIRQMV";
        assert_eq!(
            infohash_from_magnet(m).unwrap(),
            "cfe1119f124881ca70f7306f32e292194c88c195"
        );
    }

    #[test]
    fn accepts_v2_btmh() {
        let m = "magnet:?xt=urn:btmh:1220caf1e1c30e81cb361b9ee167c4aa64228a7fa4fa9f6105232b28ad099f3a302e&dn=x";
        assert_eq!(
            infohash_from_magnet(m).unwrap(),
            "caf1e1c30e81cb361b9ee167c4aa64228a7fa4fa9f6105232b28ad099f3a302e"
        );
    }

    #[test]
    fn a_huge_file_range_is_not_written_out() {
        let hash = "abcdef0123456789abcdef0123456789abcdef01";
        let m = format!("magnet:?so=0-{}&xt=urn:btih:{hash}#top", usize::MAX);
        assert_eq!(infohash_from_magnet(&m).unwrap(), hash);
    }

    #[test]
    fn rejects_non_magnet_and_bad_hash() {
        assert!(validate_magnet("https://nyaa.si/download/1.torrent").is_err());
        assert!(validate_magnet("magnet:?dn=no-hash-here").is_err());
        assert!(validate_magnet("magnet:?xt=urn:btih:nothex").is_err());
        assert!(validate_magnet("").is_err());
    }
}
