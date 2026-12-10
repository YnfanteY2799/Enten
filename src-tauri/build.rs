fn main() {
    tauri_build::build();

    // ponytail: the lib's unit-test harness is not the app binary, so it never gets
    // the comctl32 v6 manifest tauri embeds into the real executable. A transitive
    // dep statically imports `comctl32!TaskDialogIndirect`, which only the v6
    // side-by-side assembly exports, so the test `.exe` fails to load on Windows with
    // STATUS_ENTRYPOINT_NOT_FOUND. A build script cannot see "is this a test build",
    // so declare the dependency for every link on windows-msvc; the app bin/cdylib
    // already resolve comctl32 v6 the same way, so this is a redundant no-op for them.
    // Ceiling: MSVC-linker specific; a windows-gnu target would need a different flag.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
    {
        println!(
            "cargo:rustc-link-arg=/MANIFESTDEPENDENCY:type='win32' name='Microsoft.Windows.Common-Controls' version='6.0.0.0' processorArchitecture='*' publicKeyToken='6595b64144ccf1df' language='*'"
        );
    }
}
