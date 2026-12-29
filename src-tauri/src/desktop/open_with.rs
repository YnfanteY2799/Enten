//! *Open with Enten* for video files (M18, `player.openWith`): one entry in Windows, for this user only. It never makes
//! Enten the default program. Other systems have nothing here yet.

use crate::settings::Settings;

/// Makes Windows agree with the setting.
pub fn sync(settings: &Settings) {
    let on = settings.player.get("openWith").and_then(|on| on.as_bool()) == Some(true);
    #[cfg(windows)]
    if let Err(e) = entry::sync(on) {
        tracing::warn!(error = %e, on, "the entry for Open with was not changed");
    }
    #[cfg(not(windows))]
    let _ = on;
}

#[cfg(windows)]
mod entry {
    use std::path::Path;

    use windows_registry::CURRENT_USER;

    use crate::player::watch::VIDEO_KINDS;

    fn place(exe: &Path) -> Option<String> {
        let name = exe.file_name()?.to_str()?;
        Some(format!(r"Software\Classes\Applications\{name}"))
    }

    fn command(exe: &Path) -> String {
        format!("\"{}\" \"%1\"", exe.display())
    }

    /// The program the entry starts now.
    fn current(place: &str) -> Option<String> {
        let key = CURRENT_USER.open(format!(r"{place}\shell\open\command"));
        key.and_then(|key| key.get_string("")).ok()
    }

    pub fn sync(on: bool) -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        set(&exe, on)
    }

    pub fn set(exe: &Path, on: bool) -> Result<(), String> {
        let place = place(exe).ok_or("the program has no name")?;
        let ours = current(&place).is_some_and(|now| now == command(exe));
        let done = match (on, ours) {
            (true, false) => write(&place, exe),
            // Another copy of Enten may have made it: that one stays.
            (false, true) => CURRENT_USER.remove_tree(&place),
            _ => Ok(()),
        };
        done.map_err(|e| e.to_string())
    }

    fn write(place: &str, exe: &Path) -> windows_registry::Result<()> {
        CURRENT_USER
            .create(place)?
            .set_string("FriendlyAppName", "Enten")?;
        CURRENT_USER
            .create(format!(r"{place}\shell\open\command"))?
            .set_string("", command(exe))?;
        let types = CURRENT_USER.create(format!(r"{place}\SupportedTypes"))?;
        for kind in VIDEO_KINDS {
            types.set_string(format!(".{kind}"), "")?;
        }
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn the_entry_comes_and_goes_and_another_copy_keeps_its_own() {
            let name = format!("enten-test-{}.exe", uuid::Uuid::new_v4().simple());
            let (exe, other) = (
                Path::new(r"C:\A").join(&name),
                Path::new(r"C:\B").join(&name),
            );
            let place = place(&exe).unwrap();
            set(&exe, true).unwrap();
            assert_eq!(current(&place).unwrap(), format!(r#""C:\A\{name}" "%1""#));
            let types = CURRENT_USER
                .open(format!(r"{place}\SupportedTypes"))
                .unwrap();
            assert_eq!(types.values().unwrap().count(), VIDEO_KINDS.len());
            drop(types);
            set(&other, false).unwrap();
            assert!(current(&place).is_some());
            set(&exe, false).unwrap();
            assert!(CURRENT_USER.open(&place).is_err());
        }
    }
}
