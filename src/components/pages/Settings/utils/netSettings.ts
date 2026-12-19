import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { useCallback, useEffect, useState } from "react";

/** Only the keys the Network + Downloads panes edit; the backend owns the rest of each object. */
export type SeedAction = "pause" | "remove";
export type StalledAction = "offer" | "auto" | "off";
export type PowerAction = "none" | "throttle" | "pause";
export type ProxyKind = "none" | "socks5" | "http";

export type DownloadsPrefs = {
	seedRatio: number;
	seedHours: number;
	killSwitch: boolean;
	seedPrivate: boolean;
	stopWhenDone: boolean;
	seedAction: SeedAction;
	guardAutoResume: boolean;
	guardBlockStart: boolean;
	bindInterface: string | null;
	/** Kibibytes per second. `null` or `0` is no limit. */
	limitDownKbps: number | null;
	limitUpKbps: number | null;
	maxActive: number;
	stalledAfterMin: number;
	stalledAction: StalledAction;
};

export type StoragePrefs = { reserveGb: number; preflight: boolean; alertBelowGb: number; pauseWhenLow: boolean };

export type PowerPrefs = { onBattery: PowerAction; onMetered: PowerAction; throttlePct: number; resumeOnPower: boolean };

export type ProxyPrefs = {
	host: string;
	port: number;
	peers: boolean;
	kind: ProxyKind;
	sources: boolean;
	trackers: boolean;
	remoteDns: boolean;
	failClosed: boolean;
	username: string | null;
};

export type BlocklistsPrefs = { enabled: boolean };

export type WhenDoneAction = "none" | "sleep" | "shutdown" | "quit";

export type DesktopPrefs = {
	tray: boolean;
	closeToTray: boolean;
	trayFirstClose: boolean;
	autostart: boolean;
	autostartTray: boolean;
	whenDone: WhenDoneAction;
	whenDoneOnce: boolean;
	shortcuts: { enabled: boolean; show: string; pauseAll: string };
};

export type MediaControlsPrefs = { enabled: boolean; showTitles: boolean };

/** F82 / F29 bandwidth door. Stored as an untyped Map on the Rust side until the weekly grid lands. */
export type BandwidthPrefs = {
	override: { kind: "hour" | "tomorrow"; until: number } | null;
	scheduleEnabled: boolean;
	idleAfterMin: number;
	idleOnly: boolean;
};

export type FoldersPrefs = {
	anime: string;
	manga: string;
};

type SliceMap = {
	power: PowerPrefs;
	storage: StoragePrefs;
	downloads: DownloadsPrefs;
	desktop: DesktopPrefs;
	bandwidth: BandwidthPrefs;
	folders: FoldersPrefs;
	"player.mediaControls": MediaControlsPrefs;
	"network.proxy": ProxyPrefs;
	"network.blocklists": BlocklistsPrefs;
};

type SliceKey = keyof SliceMap;

/** Mirrors `settings.rs` defaults so the pane renders sensibly before (or without) the backend. */
const SLICE_DEFAULTS: SliceMap = {
	"network.proxy": { kind: "none", host: "", port: 1080, username: null, peers: true, trackers: true, sources: true, remoteDns: true, failClosed: true },
	power: { onBattery: "throttle", onMetered: "pause", throttlePct: 30, resumeOnPower: true },
	storage: { reserveGb: 15, preflight: true, alertBelowGb: 10, pauseWhenLow: true },
	desktop: {
		tray: true,
		whenDone: "none",
		autostart: false,
		closeToTray: true,
		whenDoneOnce: true,
		autostartTray: true,
		trayFirstClose: true,
		shortcuts: { enabled: true, show: "CommandOrControl+Alt+E", pauseAll: "CommandOrControl+Alt+P" },
	},
	"player.mediaControls": { enabled: true, showTitles: true },
	"network.blocklists": { enabled: true },
	bandwidth: { scheduleEnabled: true, idleOnly: false, idleAfterMin: 5, override: null },
	folders: { anime: "", manga: "" },
	downloads: {
		seedRatio: 1,
		seedHours: 48,
		killSwitch: false,
		seedPrivate: true,
		seedAction: "pause",
		stopWhenDone: false,
		bindInterface: null,
		guardAutoResume: true,
		guardBlockStart: true,
		limitDownKbps: null,
		limitUpKbps: null,
		maxActive: 3,
		stalledAfterMin: 30,
		stalledAction: "offer",
	},
};

function readSlice(settings: unknown, path: SliceKey): unknown {
	return path.split(".").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), settings);
}

/** `("network.proxy", p)` → `{ network: { proxy: p } }` — an RFC 7386 merge patch for `settings_set`. */
function buildPatch(path: SliceKey, next: object): Record<string, unknown> {
	return path.split(".").reduceRight<Record<string, unknown>>((inner, key) => ({ [key]: inner }), next as Record<string, unknown>);
}

/** Best-effort text from a rejected `invoke` (`IpcError` object or string); empty when there is nothing readable. */
export function ipcErrorMessage(error: unknown): string {
	if (typeof error === "string") return error;
	if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
	return "";
}

/**
 * One slice of `settings.json`: loads it once, patches locally and syncs only the changed keys.
 *
 * Trap: the patch is a merge patch, so pass only what changed. Sending `null` removes the key (back to its default).
 */
export function useSettingsSlice<K extends SliceKey>(path: K): { value: SliceMap[K]; ready: boolean; patch: (next: Partial<SliceMap[K]>) => void } {
	// State
	const [value, setValue] = useState<SliceMap[K]>(SLICE_DEFAULTS[path]);
	const [ready, setReady] = useState<boolean>(false);

	// Memoized Functions
	const patch = useCallback(
		(next: Partial<SliceMap[K]>): void => {
			setValue((prev) => ({ ...prev, ...next }));
			syncSettingsPatch(buildPatch(path, next));
		},
		[path],
	);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			const raw = readSlice(settings, path);
			setValue({ ...SLICE_DEFAULTS[path], ...(raw && typeof raw === "object" ? raw : {}) });
			setReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, [path]);

	return { value, ready, patch };
}

// Re-Exports
export type { Blocklist, BlocklistStats, NetInterface, ProxyTestResult } from "@/api/Network/index.ts";
