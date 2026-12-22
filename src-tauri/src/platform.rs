//! `platform_info` (F112, D-59 b): which OS the app runs on and, on Linux, the WebKitGTK the process actually loaded.
//!
//! The version is a hint shown next to *Blur effects*; it never switches blur on by itself, because the GPU driver matters as much.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Platform {
    Windows,
    Macos,
    Linux,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct WebkitVersion {
    pub major: u32,
    pub minor: u32,
    pub micro: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct PlatformInfo {
    pub platform: Platform,
    /// `None` off Linux.
    pub webkitgtk: Option<WebkitVersion>,
}

pub fn current() -> PlatformInfo {
    PlatformInfo {
        platform: platform(),
        webkitgtk: webkitgtk(),
    }
}

fn platform() -> Platform {
    if cfg!(target_os = "windows") {
        Platform::Windows
    } else if cfg!(target_os = "macos") {
        Platform::Macos
    } else if cfg!(target_os = "linux") {
        Platform::Linux
    } else {
        Platform::Other
    }
}

/// The library linked at runtime: an AppImage can bundle an older one than the distro lists, and the user agent does not say.
#[cfg(target_os = "linux")]
fn webkitgtk() -> Option<WebkitVersion> {
    // SAFETY: these take no arguments and return constants of the loaded library; they are safe from any thread.
    let (major, minor, micro) = unsafe {
        (
            webkit2gtk_sys::webkit_get_major_version(),
            webkit2gtk_sys::webkit_get_minor_version(),
            webkit2gtk_sys::webkit_get_micro_version(),
        )
    };
    Some(WebkitVersion {
        major,
        minor,
        micro,
    })
}

#[cfg(not(target_os = "linux"))]
fn webkitgtk() -> Option<WebkitVersion> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_as_the_ipc_type() {
        let info = PlatformInfo {
            platform: Platform::Linux,
            webkitgtk: Some(WebkitVersion {
                major: 2,
                minor: 52,
                micro: 1,
            }),
        };
        assert_eq!(
            serde_json::to_value(info).unwrap(),
            serde_json::json!({ "platform": "linux", "webkitgtk": { "major": 2, "minor": 52, "micro": 1 } })
        );
        let off = PlatformInfo {
            platform: Platform::Macos,
            webkitgtk: None,
        };
        assert_eq!(
            serde_json::to_value(off).unwrap(),
            serde_json::json!({ "platform": "macos", "webkitgtk": null })
        );
    }

    #[test]
    fn reports_this_build_and_a_version_only_on_linux() {
        let info = current();
        if cfg!(target_os = "windows") {
            assert_eq!(info.platform, Platform::Windows);
        }
        assert_eq!(info.webkitgtk.is_some(), cfg!(target_os = "linux"));
    }
}
