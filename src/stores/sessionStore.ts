import { lockCheck, lockNow, lockOsVerify, lockStatus, type AutoLock, type LockFlags } from "@/api/Lock/index.ts";
import { defaultSchedule } from "@/utils/functions/schedule.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";

import type { ScheduleCell, SidebarNotice } from "@/types/common.ts";

function readPasskey(flags: LockFlags | undefined): boolean {
	return flags?.passkey !== false;
}

type LockChanged = { locked: boolean };

type CurtainPayload = { visible: boolean };

function readAutoLock(flags: LockFlags | undefined): AutoLock {
	return flags?.autoLock ?? "5";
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
	/** What the bell lists. Empty until something writes notifications (F10, M13). */
	notices: Array<SidebarNotice>;
	panelOpen: boolean;
	setPanelOpen: (open: boolean) => void;
	markAllRead: () => void;
	/** 336 half-hour cells, Monday first. A placeholder that nothing shows until the week editor (F29, M09). */
	schedule: Array<ScheduleCell>;
};

/**
 * Session chrome: lock is backed by `lock_*` IPC; notices stay empty and the schedule a placeholder until those screens land.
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
		void lockNow()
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
			const status = await lockCheck(pin);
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
			const result = await lockOsVerify(true);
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
			const status = await lockStatus();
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
	notices: [],
	panelOpen: false,
	schedule: defaultSchedule(),
	setPanelOpen: (panelOpen: boolean): void => set({ panelOpen }),
	markAllRead: (): void => set((state) => ({ notices: state.notices.map((notice) => ({ ...notice, read: true })) })),
}));

export function readWaitS(cause: unknown): number {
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
		// Nobody touches anything while a video plays. The time starts once it is paused or over.
		if (!lockEnabled || locked || ms === null || usePlayerStore.getState().playing) return;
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
			void useSessionStore
				.getState()
				.hydrateLock()
				.then((): void => {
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

	const unsubPlayer = usePlayerStore.subscribe(({ playing }, prev) => {
		if (playing !== prev.playing) armIdle();
	});

	return (): void => {
		cancelled = true;
		clearIdle();
		unsubStore();
		unsubPlayer();
		for (const name of activityEvents) {
			window.removeEventListener(name, onActivity, activityOpts);
		}
		for (const fn of unlistens) fn();
	};
}
