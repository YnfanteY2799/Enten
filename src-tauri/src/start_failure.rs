//! What a person sees when Enten cannot start.
//!
//! A release build has no console, and the screens that could help are inside the app. Without this, a start that fails
//! closes the app without a word, and does so each time until its cause is gone: a database that does not open, one
//! that a newer Enten changed, settings of a newer Enten, a restore that cannot move its files.

use std::path::Path;

use tauri::Manager;

/// Says why Enten could not start and where its data is, and ends the process when the message is closed.
pub fn tell(app: &tauri::App, error: &dyn std::error::Error) -> ! {
    tracing::error!(%error, "Enten could not start");
    let dir = app.path().app_data_dir().unwrap_or_default();
    show(&text(&locale_of(&dir), &error.to_string(), &dir));
    std::process::exit(1)
}

/// The language of the app, from the settings file as it is: the settings may be what did not load.
fn locale_of(dir: &Path) -> String {
    std::fs::read_to_string(dir.join("settings.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|settings| Some(settings.get("locale")?.as_str()?.to_owned()))
        .unwrap_or_default()
}

fn text(locale: &str, error: &str, dir: &Path) -> String {
    let dir = dir.display();
    match locale {
        "es" => format!(
            "Enten no pudo abrirse.\n\n{error}\n\nTus datos están en:\n{dir}\n\nLas copias de seguridad automáticas \
             están ahí, en la carpeta «backups»."
        ),
        _ => format!(
            "Enten could not start.\n\n{error}\n\nYour data is in:\n{dir}\n\nThe automatic backups are there, in the \
             folder \"backups\"."
        ),
    }
}

#[cfg(windows)]
fn show(text: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        MB_ICONERROR, MB_OK, MB_SETFOREGROUND, MessageBoxW,
    };
    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain(Some(0)).collect() };
    let (text, title) = (wide(text), wide("Enten"));
    let style = MB_OK | MB_ICONERROR | MB_SETFOREGROUND;
    // SAFETY: both strings end with a zero and live until the call returns. No window owns the box.
    unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), style) };
}

#[cfg(not(windows))]
fn show(text: &str) {
    // ponytail: only the terminal. The dialog plugin cannot show a box before the app runs; `rfd` by itself is the
    // upgrade.
    eprintln!("{text}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_message_says_what_failed_and_where_the_data_is() {
        let dir = Path::new("C:/data/com.enten.app");
        let said = text(
            "en",
            "migration 52 was applied before and is not known",
            dir,
        );
        assert!(said.starts_with("Enten could not start."));
        assert!(said.contains("migration 52") && said.contains("com.enten.app"));
        assert!(text("es", "x", dir).starts_with("Enten no pudo abrirse."));
        // A language that is not known, or none: English.
        assert!(text("", "x", dir).starts_with("Enten could not start."));
    }

    #[test]
    fn the_language_is_read_from_the_file_also_when_the_settings_do_not_load() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(locale_of(dir.path()), "");
        // Settings of a newer Enten: they do not load, and they still say the language.
        let newer = r#"{ "schema": 9, "locale": "es", "new": {} }"#;
        std::fs::write(dir.path().join("settings.json"), newer).unwrap();
        assert_eq!(locale_of(dir.path()), "es");
        std::fs::write(dir.path().join("settings.json"), "{ broken").unwrap();
        assert_eq!(locale_of(dir.path()), "");
    }
}
