import { invoke } from "@tauri-apps/api/core";

export type DesktopStatus = {
	tray: boolean;
	autostart: boolean;
	trayAvailable: boolean;
	shortcuts: { show: string; pauseAll: string; registered: boolean };
};

export type WhenDonePayload = { action?: string; endsAt?: number; cancelled?: boolean };
export type RegisterShortcutsResult = { registered: boolean; conflict?: string };
export type WhenDoneAction = "none" | "sleep" | "shutdown" | "quit";
export type ClipboardMagnet = { magnet: string; name?: string };

export function desktopStatus(): Promise<DesktopStatus> {
	return invoke<DesktopStatus>("desktop_status");
}

export function desktopSetAutostart(enabled: boolean, hidden: boolean): Promise<DesktopStatus> {
	return invoke<DesktopStatus>("desktop_set_autostart", { enabled, hidden });
}

export function desktopRegisterShortcuts(pair: { show: string; pauseAll: string } | null): Promise<RegisterShortcutsResult> {
	return invoke<RegisterShortcutsResult>("desktop_register_shortcuts", { pair });
}

export function whenDoneSet(action: WhenDoneAction, once: boolean): Promise<{ ok: true }> {
	return invoke("when_done_set", { action, once });
}

export function whenDoneCancel(): Promise<{ ok: true }> {
	return invoke("when_done_cancel");
}

export function clipboardWatch(enabled: boolean): Promise<{ ok: true }> {
	return invoke("clipboard_watch", { enabled });
}

export type MediaSessionUpdate = {
	title: string;
	subtitle?: string;
	artUrl?: string;
	playing: boolean;
	/** When true, Rust forces the generic title and strips art (incognito-safe). */
	incognito?: boolean;
};

export type MediaKey = "play" | "pause" | "next" | "previous" | "stop";

/** Push (or clear with `null`) the OS media session. Player half is M18. */
export function mediaSessionUpdate(update: MediaSessionUpdate | null): Promise<{ ok: true }> {
	return invoke("media_session_update", { update });
}

/** Saves a file dropped on the window and returns its path (F171). The bytes go as the raw request body. */
export function dropFile(file: File): Promise<string> {
	return file.arrayBuffer().then((bytes) => invoke<string>("drop_file", bytes, { headers: { "x-file-name": encodeURIComponent(file.name) } }));
}
