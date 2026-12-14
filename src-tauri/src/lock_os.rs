//! OS hooks for the app lock (F33): minimise, focus curtain, secure screen, session lock / sleep.
//!
//! Spec: `docs/reference/security-lock.md` §1.2, `docs/build/06b-setup-lock.md` §6.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, Window, WindowEvent};

use crate::lock::{LockService, LockTrigger};
use crate::settings::SettingsStore;

const EVENT_CURTAIN: &str = "enten:privacy-curtain";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CurtainPayload {
    visible: bool,
}

/// Wire window events + platform session watchers after `LockService` is managed.
pub fn install(app: &AppHandle) {
    let app_for_screen = app.clone();
    tauri::async_runtime::spawn(async move {
        let on = match app_for_screen.try_state::<SettingsStore>() {
            Some(settings) => crate::lock::flags_secure_screen(&settings)
                .await
                .unwrap_or(true),
            None => true,
        };
        apply_secure_screen(&app_for_screen, on);
    });
    start_platform_watchers(app.clone());
}

/// Tauri `on_window_event` handler: minimise → lock, blur/hide → opaque curtain.
pub fn handle_window_event(window: &Window, event: &WindowEvent) {
    match event {
        WindowEvent::Focused(focused) => {
            if *focused {
                emit_curtain(window.app_handle(), false);
            } else {
                maybe_show_curtain(window.app_handle().clone());
            }
        }
        WindowEvent::Resized(_) => {
            if window.is_minimized().unwrap_or(false) {
                spawn_trigger(window.app_handle().clone(), LockTrigger::Minimize);
                maybe_show_curtain(window.app_handle().clone());
            }
        }
        _ => {}
    }
}

/// Apply (or clear) capture exclusion. `on` is the flag the caller already decided.
pub fn apply_secure_screen(app: &AppHandle, on: bool) {
    if !on {
        emit_curtain(app, false);
    }
    if let Some(window) = app.get_webview_window("main") {
        set_capture_excluded(&window, on);
    }
}

fn emit_curtain(app: &AppHandle, visible: bool) {
    let _ = app.emit(EVENT_CURTAIN, CurtainPayload { visible });
}

fn maybe_show_curtain(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let Some(settings) = app.try_state::<SettingsStore>() else {
            return;
        };
        let on = crate::lock::flags_secure_screen(&settings)
            .await
            .unwrap_or(true);
        // Focus may have returned while settings were loading. A late show would stick the curtain.
        let focused = app
            .get_webview_window("main")
            .and_then(|window| window.is_focused().ok())
            .unwrap_or(true);
        if on && !focused {
            emit_curtain(&app, true);
        }
    });
}

fn spawn_trigger(app: AppHandle, trigger: LockTrigger) {
    tauri::async_runtime::spawn(async move {
        let Some(lock) = app.try_state::<LockService>() else {
            return;
        };
        let Some(settings) = app.try_state::<SettingsStore>() else {
            return;
        };
        let _ = lock.lock_on_trigger(&app, &settings, trigger).await;
    });
}

fn set_capture_excluded(window: &WebviewWindow, on: bool) {
    #[cfg(windows)]
    {
        windows_secure_screen(window, on);
    }
    #[cfg(target_os = "macos")]
    {
        macos_secure_screen(window, on);
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (window, on);
    }
}

fn start_platform_watchers(app: AppHandle) {
    #[cfg(windows)]
    {
        windows_session_lock_watcher(app);
    }
    #[cfg(target_os = "macos")]
    {
        macos_sleep_watcher(app);
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = app;
    }
}

/// Result of an OS consent prompt (Windows Hello today).
#[derive(Debug, Clone)]
pub enum VerifyOutcome {
    Verified,
    /// Cancelled, declined, unavailable, or API error — `reason` is safe to show in Settings.
    Failed(String),
}

/// Prompt Windows Hello / OS user consent. Blocks the calling thread until the dialog closes.
///
/// Call from `spawn_blocking` — WinRT `.join()` parks the worker while the UI thread keeps pumping.
/// When `password_fallback` is set (Forgot / Settings probe), CredUI runs if Hello is unavailable
/// or the user cancels Hello.
pub fn verify_user(app: &AppHandle, message: &str, password_fallback: bool) -> VerifyOutcome {
    #[cfg(windows)]
    {
        windows_user_consent(app, message, password_fallback)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, message, password_fallback);
        // ponytail: macOS LAContext / Linux polkit not wired; Forgot falls back to lock.json copy.
        VerifyOutcome::Failed("OS unlock is not available on this platform yet.".into())
    }
}

// —— Windows ————————————————————————————————————————————————————————————————

#[cfg(windows)]
fn windows_secure_screen(window: &WebviewWindow, on: bool) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
    };

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let affinity = if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE };
    // SAFETY: HWND comes from the live Tauri window; affinity is a documented Win32 constant.
    unsafe {
        let _ = SetWindowDisplayAffinity(hwnd.0 as _, affinity);
    }
}

#[cfg(windows)]
fn windows_session_lock_watcher(app: AppHandle) {
    std::thread::Builder::new()
        .name("enten-wts".into())
        .spawn(move || {
            if let Err(e) = run_wts_loop(app) {
                tracing::warn!(error = %e, "WTS session lock watcher exited");
            }
        })
        .ok();
}

#[cfg(windows)]
fn run_wts_loop(app: AppHandle) -> Result<(), String> {
    use std::mem::zeroed;
    use std::ptr;

    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::RemoteDesktop::{
        NOTIFY_FOR_THIS_SESSION, WTSRegisterSessionNotification, WTSUnRegisterSessionNotification,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CS_HREDRAW, CS_VREDRAW, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW,
        GetMessageW, MSG, RegisterClassW, TranslateMessage, WM_DESTROY, WM_WTSSESSION_CHANGE,
        WNDCLASSW,
    };

    const WTS_SESSION_LOCK: usize = 0x7;
    // Message-only parent (HWND_MESSAGE).
    const HWND_MESSAGE: HWND = -3isize as HWND;

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_DESTROY {
            return 0;
        }
        // SAFETY: forwarding to the system default for an unowned message-only window.
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }

    let class_name = wide("EntenLockWts");
    let wnd_class = WNDCLASSW {
        style: CS_HREDRAW | CS_VREDRAW,
        lpfnWndProc: Some(wnd_proc),
        cbClsExtra: 0,
        cbWndExtra: 0,
        hInstance: ptr::null_mut(),
        hIcon: ptr::null_mut(),
        hCursor: ptr::null_mut(),
        hbrBackground: ptr::null_mut(),
        lpszMenuName: ptr::null(),
        lpszClassName: class_name.as_ptr(),
    };

    // SAFETY: registering a process-local window class for our message-only HWND.
    let atom = unsafe { RegisterClassW(&wnd_class) };
    if atom == 0 {
        return Err("RegisterClassW failed".into());
    }

    // SAFETY: creates a message-only window; class was just registered.
    let hwnd = unsafe {
        CreateWindowExW(
            0,
            class_name.as_ptr(),
            ptr::null(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null(),
        )
    };
    if hwnd.is_null() {
        return Err("CreateWindowExW failed".into());
    }

    // SAFETY: hwnd is our message-only window; unregister on exit below.
    let registered = unsafe { WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION) };
    if registered == 0 {
        unsafe {
            DestroyWindow(hwnd);
        }
        return Err("WTSRegisterSessionNotification failed".into());
    }

    let mut msg: MSG = unsafe { zeroed() };
    loop {
        // SAFETY: standard GetMessage pump for the thread that owns hwnd.
        let ok = unsafe { GetMessageW(&mut msg, ptr::null_mut(), 0, 0) };
        if ok == 0 || ok == -1 {
            break;
        }
        if msg.message == WM_WTSSESSION_CHANGE && msg.wParam == WTS_SESSION_LOCK {
            spawn_trigger(app.clone(), LockTrigger::SystemLock);
        }
        unsafe {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }

    unsafe {
        WTSUnRegisterSessionNotification(hwnd);
        DestroyWindow(hwnd);
    }
    Ok(())
}

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Windows Hello, then optional CredUI password when `password_fallback` is set.
#[cfg(windows)]
fn windows_user_consent(app: &AppHandle, message: &str, password_fallback: bool) -> VerifyOutcome {
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, CoUninitialize};

    // WinRT / CredUI need COM on this worker; ignore "already initialized" and continue.
    let com_owned = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };

    let hello = windows_hello(app, message);
    let outcome = match hello {
        VerifyOutcome::Verified => VerifyOutcome::Verified,
        VerifyOutcome::Failed(reason) if password_fallback => {
            tracing::info!(%reason, "Hello not used; trying Windows password (CredUI)");
            windows_credui(app, message)
        }
        other => other,
    };

    if com_owned {
        // SAFETY: we successfully initialized COM on this thread above.
        unsafe {
            CoUninitialize();
        }
    }
    outcome
}

#[cfg(windows)]
fn windows_main_hwnd(app: &AppHandle) -> windows::Win32::Foundation::HWND {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};

    let mut hwnd = app
        .get_webview_window("main")
        .and_then(|w| w.hwnd().ok())
        .unwrap_or(HWND(std::ptr::null_mut()));
    if hwnd.0.is_null() {
        // SAFETY: system call; foreground top-level HWND or null.
        hwnd = unsafe { GetForegroundWindow() };
    }
    if !hwnd.0.is_null() {
        // SAFETY: live top-level window; focus helps Hello / CredUI parent correctly.
        unsafe {
            let _ = SetForegroundWindow(hwnd);
        }
    }
    hwnd
}

/// Windows Hello via `UserConsentVerifier`, parented to the main (or foreground) window.
#[cfg(windows)]
fn windows_hello(app: &AppHandle, message: &str) -> VerifyOutcome {
    use windows::Security::Credentials::UI::{
        UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability,
    };
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows::core::{HSTRING, factory};
    use windows_future::IAsyncOperation;

    let availability = match UserConsentVerifier::CheckAvailabilityAsync().and_then(|op| op.join())
    {
        Ok(a) => a,
        Err(e) => {
            tracing::warn!(error = %e, "UserConsentVerifier availability check failed");
            return VerifyOutcome::Failed(format!("Could not check Windows Hello ({e})."));
        }
    };
    match availability {
        UserConsentVerifierAvailability::Available
        | UserConsentVerifierAvailability::DeviceBusy => {}
        UserConsentVerifierAvailability::DeviceNotPresent => {
            return VerifyOutcome::Failed("No Windows Hello device on this PC.".into());
        }
        UserConsentVerifierAvailability::NotConfiguredForUser => {
            return VerifyOutcome::Failed(
                "Windows Hello isn't set up for this Windows account.".into(),
            );
        }
        UserConsentVerifierAvailability::DisabledByPolicy => {
            return VerifyOutcome::Failed("Windows Hello is turned off by policy.".into());
        }
        other => {
            tracing::info!(?other, "Windows Hello not available");
            return VerifyOutcome::Failed(format!("Windows Hello unavailable ({other:?})."));
        }
    }

    let hwnd = windows_main_hwnd(app);
    let prompt = HSTRING::from(message);
    let result = (|| -> windows::core::Result<UserConsentVerificationResult> {
        let interop = factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
        // SAFETY: HWND is null or a live window; message is a valid HSTRING.
        let op: IAsyncOperation<UserConsentVerificationResult> =
            unsafe { interop.RequestVerificationForWindowAsync(hwnd, &prompt)? };
        op.join()
    })();

    match result {
        Ok(UserConsentVerificationResult::Verified) => VerifyOutcome::Verified,
        Ok(UserConsentVerificationResult::Canceled) => VerifyOutcome::Failed("Cancelled.".into()),
        Ok(UserConsentVerificationResult::RetriesExhausted) => {
            VerifyOutcome::Failed("Too many failed Hello attempts. Try again later.".into())
        }
        Ok(other) => {
            tracing::info!(?other, "Windows Hello verification not verified");
            VerifyOutcome::Failed(format!("Windows Hello said no ({other:?})."))
        }
        Err(e) => {
            tracing::warn!(error = %e, "Windows Hello verification failed");
            VerifyOutcome::Failed(format!("Windows Hello failed ({e})."))
        }
    }
}

/// Windows password dialog (`CredUIPromptForCredentialsW`) + `LogonUserW` check.
#[cfg(windows)]
fn windows_credui(app: &AppHandle, message: &str) -> VerifyOutcome {
    use windows::Win32::Foundation::{CloseHandle, ERROR_CANCELLED, HANDLE};
    use windows::Win32::Security::Credentials::{
        CREDUI_FLAGS_ALWAYS_SHOW_UI, CREDUI_FLAGS_DO_NOT_PERSIST, CREDUI_FLAGS_GENERIC_CREDENTIALS,
        CREDUI_FLAGS_KEEP_USERNAME, CREDUI_INFOW, CREDUI_MAX_USERNAME_LENGTH,
        CredUIPromptForCredentialsW,
    };
    use windows::Win32::Security::{LOGON32_LOGON_NETWORK, LOGON32_PROVIDER_DEFAULT, LogonUserW};
    use windows::Win32::System::WindowsProgramming::GetUserNameW;
    use windows::core::{PCWSTR, PWSTR};

    const MAX_PASSWORD: usize = 256;

    let hwnd = windows_main_hwnd(app);
    let message_w = wide(message);
    let caption_w = wide("Enten");
    let target_w = wide("Enten");

    let ui = CREDUI_INFOW {
        cbSize: std::mem::size_of::<CREDUI_INFOW>() as u32,
        hwndParent: hwnd,
        pszMessageText: PCWSTR(message_w.as_ptr()),
        pszCaptionText: PCWSTR(caption_w.as_ptr()),
        hbmBanner: windows::Win32::Graphics::Gdi::HBITMAP(std::ptr::null_mut()),
    };

    let mut username = vec![0u16; CREDUI_MAX_USERNAME_LENGTH as usize + 1];
    let mut password = vec![0u16; MAX_PASSWORD + 1];

    // Prefill with the signed-in Windows user so CredUI stays on "prove it's you".
    {
        let mut n = username.len() as u32;
        // SAFETY: buffer length passed in `n`; GetUserNameW writes a null-terminated name.
        if unsafe { GetUserNameW(Some(PWSTR(username.as_mut_ptr())), &mut n) }.is_err() {
            username.fill(0);
        }
    }

    let flags = CREDUI_FLAGS_GENERIC_CREDENTIALS
        | CREDUI_FLAGS_DO_NOT_PERSIST
        | CREDUI_FLAGS_ALWAYS_SHOW_UI
        | CREDUI_FLAGS_KEEP_USERNAME;

    // SAFETY: ui pointers stay alive for this call; buffers sized for CredUI limits.
    let err = unsafe {
        CredUIPromptForCredentialsW(
            Some(&ui as *const _),
            PCWSTR(target_w.as_ptr()),
            None,
            0,
            &mut username,
            &mut password,
            None,
            flags,
        )
    };

    if err == ERROR_CANCELLED {
        zero_u16(&mut password);
        return VerifyOutcome::Failed("Cancelled.".into());
    }
    if err.0 != 0 {
        zero_u16(&mut password);
        return VerifyOutcome::Failed(format!("Windows password prompt failed ({err:?})."));
    }

    let mut token = HANDLE(std::ptr::null_mut());
    // SAFETY: non-null token out-param required; username/password are null-terminated CredUI buffers.
    let logon = unsafe {
        LogonUserW(
            PCWSTR(username.as_ptr()),
            None,
            PCWSTR(password.as_ptr()),
            LOGON32_LOGON_NETWORK,
            LOGON32_PROVIDER_DEFAULT,
            &mut token,
        )
    };
    zero_u16(&mut password);

    match logon {
        Ok(()) => {
            if !token.0.is_null() {
                // SAFETY: token from a successful LogonUserW.
                unsafe {
                    let _ = CloseHandle(token);
                }
            }
            VerifyOutcome::Verified
        }
        Err(_) => VerifyOutcome::Failed("That Windows password didn't work.".into()),
    }
}

#[cfg(windows)]
fn zero_u16(buf: &mut [u16]) {
    for c in buf.iter_mut() {
        // Best-effort wipe; volatile write so the compiler keeps it.
        unsafe { std::ptr::write_volatile(c, 0) };
    }
}

// —— macOS —————————————————————————————————————————————————————————————————

#[cfg(target_os = "macos")]
fn macos_secure_screen(window: &WebviewWindow, on: bool) {
    // ponytail: NSWindow.sharingType = none needs AppKit messaging; capture exclusion
    // still covered by the opaque curtain. Upgrade with objc2 when we cut a mac build.
    let _ = (window, on);
}

#[cfg(target_os = "macos")]
fn macos_sleep_watcher(app: AppHandle) {
    // ponytail: NSWorkspaceScreensDidSleepNotification needs AppKit. Focused(false) +
    // curtain already cover the common hide path; wire objc2 for sleep with the mac cut.
    let _ = app;
}
