import { defaultSchedule } from "@/components/ui/sidebar/utils/schedule.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

import type { ScheduleCell, SidebarNotice } from "@/components/ui/sidebar/utils/utils.ts";

type AutoLock = "30s" | "1" | "5" | "15" | "never";

type LockStatus = { enabled: boolean; locked: boolean; waitS: number; flags: Record<string, unknown> };

function readPasskey(flags: Record<string, unknown> | undefined): boolean {
	return flags?.passkey !== false;
}

type LockChanged = { locked: boolean };

type CurtainPayload = { visible: boolean };

function isAutoLock(value: unknown): value is AutoLock {
	return value === "30s" || value === "1" || value === "5" || value === "15" || value === "never";
}

function readAutoLock(flags: Record<string, unknown> | undefined): AutoLock {
	const raw = flags?.autoLock;
	return isAutoLock(raw) ? raw : "5";
}

/** Idle ms for `security.autoLock`. `never` / unknown → null (no timer). */
function autoLockMs(value: AutoLock): number | null {
	switch (value) {
		case "30s":
			return 30_000;
		case "1":
			return 60_000;
		case "5":
			return 5 * 60_000;
		case "15":
			return 15 * 60_000;
		case "never":
			return null;
	}
}

const NOTICES: Array<SidebarNotice> = [
	{
		id: "n1",
		kind: "completed",
		title: "Frieren · Episode 28 is ready",
		body: "Filed to Anime/Frieren. Safety: checked, 1 extra skipped.",
		at: "07:12",
		read: false,
		to: "series/frieren",
	},
	{
		id: "n2",
		at: "06:58",
		read: false,
		kind: "grabbed",
		to: "downloads",
		title: "Dandadan · Episode 19 is downloading",
		body: "Rule matched SubsPlease 1080p from Nyaa (RSS).",
	},
	{ id: "n3", kind: "completed", title: "Dandadan · Ch 178 ready to read", body: "34 MiB · CBZ verified", at: "06:40", read: false, to: "read/dandadan_m" },
	{
		id: "n4",
		kind: "conflict",
		title: "2 sync conflicts",
		body: "AniList and this PC disagree on The Apothecary Diaries.",
		at: "Yesterday",
		read: false,
		to: "sync?tab=conflicts",
	},
	{ id: "n5", kind: "update", title: "Enten 1.0.3 is ready", body: "Restart to update. Never installs during active downloads.", at: "Yesterday", read: true },
	{
		id: "n6",
		kind: "source",
		title: "Home Jackett is failing",
		body: "3 timeouts in a row. Search still uses your other sources.",
		at: "Sun",
		read: true,
		to: "sources?sheet=home-jackett",
	},
	{
		id: "n7",
		kind: "nothing",
		title: "No release of Kaiju No. 8 E13 yet",
		body: "Twice the usual wait. Check groups in the rule?",
		at: "Sun",
		read: true,
		to: "following",
	},
	{
		id: "n8",
		kind: "reconnect",
		title: "Kitsu needs reconnecting",
		body: "Restored from a backup: tokens are never in backups.",
		at: "Sat",
		read: true,
		to: "sync",
	},
	{
		id: "n9",
		kind: "disk",
		title: "Disk space low · 4.2 GB left",
		body: "Queue paused. Free up space to resume.",
		at: "Fri",
		read: true,
		to: "settings?g=storage",
	},
];

type SessionState = {
	incognito: boolean;
	setIncognito: (on: boolean) => void;
	/** True when a PIN is stored (keychain). */
	lockEnabled: boolean;
	locked: boolean;
	/** Seconds left before another PIN try is allowed. */
	lockWaitS: number;
	/** Opaque privacy curtain (`secureScreen` + blur/hide). */
	curtainVisible: boolean;
	/** Idle auto-lock from `security.autoLock`. */
	autoLock: AutoLock;
	/** Offer Windows Hello / OS unlock (`security.passkey`). */
	passkey: boolean;
	lock: () => void;
	/** Unlock with PIN. Returns false on wrong / wait / lock-off. */
	unlock: (pin: string) => Promise<boolean>;
	/** Unlock with Windows Hello / OS consent. Returns false when cancelled or unavailable. */
	unlockWithOs: () => Promise<boolean>;
	/** Pull `lock_status` once (and after backend events). */
	hydrateLock: () => Promise<void>;
	notices: Array<SidebarNotice>;
	panelOpen: boolean;
	setPanelOpen: (open: boolean) => void;
	markAllRead: () => void;
	/** 336 half-hour cells, Monday first. */
	schedule: Array<ScheduleCell>;
};

/**
 * Session chrome: lock is backed by `lock_*` IPC; notices / schedule stay placeholders until those screens land.
 *
 * Trap: `unlock` is async — PinPad awaits it. Browser / no-backend keeps the lock off.
 */
export const useSessionStore = create<SessionState>((set, get) => ({
	lockWaitS: 0,
	locked: false,
	incognito: false,
	lockEnabled: false,
	curtainVisible: false,
	setIncognito: (incognito: boolean): void => set({ incognito }),
	autoLock: "5",
	passkey: true,
	lock: (): void => {
		if (!get().lockEnabled) return;
		if (!isTauriRuntime()) {
			set({ locked: true });
			return;
		}
		void invoke<LockStatus>("lock_now")
			.then((status) =>
				set({
					locked: status.locked,
					lockEnabled: status.enabled,
					lockWaitS: status.waitS,
					autoLock: readAutoLock(status.flags),
					passkey: readPasskey(status.flags),
				}),
			)
			.catch(() => {
				/* lock off / unavailable */
			});
	},
	unlock: async (pin: string): Promise<boolean> => {
		if (!isTauriRuntime()) {
			set({ locked: false, lockWaitS: 0 });
			return true;
		}
		try {
			const status = await invoke<LockStatus>("lock_check", { pin });
			set({
				locked: status.locked,
				lockEnabled: status.enabled,
				lockWaitS: status.waitS,
				autoLock: readAutoLock(status.flags),
				passkey: readPasskey(status.flags),
			});
			return !status.locked;
		} catch (cause) {
			const waitS = readWaitS(cause);
			if (waitS > 0) set({ lockWaitS: waitS });
			return false;
		}
	},
	unlockWithOs: async (): Promise<boolean> => {
		if (!get().passkey) return false;
		if (!isTauriRuntime()) {
			set({ locked: false, lockWaitS: 0 });
			return true;
		}
		try {
			const result = await invoke<{ ok: boolean }>("lock_os_verify", { unlock: true });
			if (!result.ok) return false;
			await get().hydrateLock();
			return !get().locked;
		} catch {
			return false;
		}
	},
	hydrateLock: async (): Promise<void> => {
		if (!isTauriRuntime()) return;
		try {
			const status = await invoke<LockStatus>("lock_status");
			set({
				locked: status.locked,
				lockEnabled: status.enabled,
				lockWaitS: status.waitS,
				autoLock: readAutoLock(status.flags),
				passkey: readPasskey(status.flags),
			});
		} catch {
			/* backend warming up */
		}
	},
	notices: NOTICES,
	panelOpen: false,
	schedule: defaultSchedule(),
	setPanelOpen: (panelOpen: boolean): void => set({ panelOpen }),
	markAllRead: (): void => set((state) => ({ notices: state.notices.map((notice) => ({ ...notice, read: true })) })),
}));

function readWaitS(cause: unknown): number {
	if (typeof cause !== "object" || cause === null) return 0;
	const bag = cause as { code?: unknown; details?: { seconds?: unknown } };
	if (bag.code === "wait" && typeof bag.details?.seconds === "number") return bag.details.seconds;
	return 0;
}

/** Subscribe to lock + privacy-curtain + idle auto-lock once per app lifetime. */
export function bindLockSessionEvents(): () => void {
	if (!isTauriRuntime()) return (): void => undefined;
	let cancelled = false;
	let idleTimer: number | undefined;
	const unlistens: Array<() => void> = [];

	function clearIdle(): void {
		if (idleTimer !== undefined) {
			window.clearTimeout(idleTimer);
			idleTimer = undefined;
		}
	}

	function armIdle(): void {
		clearIdle();
		if (cancelled) return;
		const { lockEnabled, locked, autoLock } = useSessionStore.getState();
		const ms = autoLockMs(autoLock);
		if (!lockEnabled || locked || ms === null) return;
		idleTimer = window.setTimeout((): void => {
			useSessionStore.getState().lock();
		}, ms);
	}

	function onActivity(): void {
		armIdle();
	}

	const activityOpts: AddEventListenerOptions = { passive: true, capture: true };
	const activityEvents: ReadonlyArray<keyof WindowEventMap> = ["pointerdown", "keydown", "wheel", "touchstart"];
	for (const name of activityEvents) {
		window.addEventListener(name, onActivity, activityOpts);
	}

	void listen<LockChanged>("enten:lock-changed", (event) => {
		if (cancelled) return;
		// Unlock / disable paths emit locked=false; refresh enabled so idle cannot keep firing after App lock is turned off.
		useSessionStore.setState({
			locked: event.payload.locked,
			...(event.payload.locked ? { curtainVisible: false } : {}),
		});
		if (!event.payload.locked) {
			void useSessionStore.getState().hydrateLock().then((): void => {
				if (!cancelled) armIdle();
			});
			return;
		}
		armIdle();
	}).then((fn) => {
		if (cancelled) fn();
		else unlistens.push(fn);
	});
	void listen<CurtainPayload>("enten:privacy-curtain", (event) => {
		if (cancelled) return;
		useSessionStore.setState({ curtainVisible: event.payload.visible });
	}).then((fn) => {
		if (cancelled) fn();
		else unlistens.push(fn);
	});

	void useSessionStore
		.getState()
		.hydrateLock()
		.then((): void => {
			if (!cancelled) armIdle();
		});

	const unsubStore = useSessionStore.subscribe((state, prev) => {
		if (state.autoLock === prev.autoLock && state.lockEnabled === prev.lockEnabled && state.locked === prev.locked) return;
		armIdle();
	});

	return (): void => {
		cancelled = true;
		clearIdle();
		unsubStore();
		for (const name of activityEvents) {
			window.removeEventListener(name, onActivity, activityOpts);
		}
		for (const fn of unlistens) fn();
	};
}
