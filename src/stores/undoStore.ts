import { create } from "zustand";
import { currentSlice } from "./settingsStore.ts";

export type ToastTone = "info" | "done" | "error" | "busy";

export type ToastInput = {
	/** A toast with the same key takes the old one's place: one toast per setting, so typing never stacks them. */
	key: string;
	text: string;
	/** Wraps the text instead of cutting it at one line: for a notice that is no use without its end. */
	wrap?: boolean;
	tone?: ToastTone;
	/** How long it stays. Default: `ui.undoSeconds` with an Undo, 5 s without one. `null` stays until replaced or closed. */
	seconds?: number | null;
	/** Shows Undo. Runs instead of `commit`. */
	undo?: () => void;
	/** The real work, run once the toast is gone without an Undo: it ran out, was closed, or was flushed. */
	commit?: () => Promise<void> | void;
	/** Keys (`torrent-5`) that lists leave out until the toast is undone or its commit has finished. */
	hides?: ReadonlyArray<string>;
	/** A second button, such as Open. */
	action?: { label: string; run: () => void };
};

export type Toast = Required<Pick<ToastInput, "key" | "text">> &
	Omit<ToastInput, "key" | "text" | "tone" | "seconds"> & {
		id: number;
		tone: ToastTone;
		/** The whole time it shows, for the countdown bar. `null` has no bar. */
		seconds: number | null;
	};

type UndoState = {
	/** Oldest first. */
	toasts: ReadonlyArray<Toast>;
	/** Waiting to be deleted: lists leave these out. */
	hidden: ReadonlySet<string>;
	/** The pointer or the focus is on the stack: the countdowns wait. */
	held: boolean;
};

/** Without an Undo there is nothing to wait for. */
const NOTICE_SECONDS = 5;
/** What a timer still has to run, by toast id. */
const timers = new Map<number, { handle: number | null; deadline: number; left: number }>();
let nextId = 1;

export const useUndoStore = create<UndoState>(() => ({ toasts: [], hidden: new Set(), held: false }));

function setHidden(keys: ReadonlyArray<string> | undefined, hide: boolean): void {
	if (!keys?.length) return;
	useUndoStore.setState((state) => {
		const hidden = new Set(state.hidden);
		for (const key of keys) {
			if (hide) hidden.add(key);
			else hidden.delete(key);
		}
		return { hidden };
	});
}

function drop(id: number): Toast | undefined {
	const toast = useUndoStore.getState().toasts.find((one) => one.id === id);
	const timer = timers.get(id);
	if (timer && timer.handle !== null) window.clearTimeout(timer.handle);
	timers.delete(id);
	useUndoStore.setState((state) => ({ toasts: state.toasts.filter((one) => one.id !== id) }));
	return toast;
}

/** Runs the toast's work, then shows the rows again: by then they are gone from the list for real, or back after a failure. */
function finish(toast: Toast): void {
	Promise.resolve(toast.commit?.())
		.catch((cause: unknown) => console.error("An undoable change failed", cause))
		.finally(() => setHidden(toast.hides, false));
}

function arm(id: number, ms: number): void {
	const deadline = Date.now() + ms;
	const handle = useUndoStore.getState().held ? null : window.setTimeout(() => closeToast(id), ms);
	timers.set(id, { handle, deadline, left: ms });
}

/**
 * Shows a toast. With `undo`, it is the undo toast of F170 / D-73: the change shows at once and `commit` waits.
 *
 * Trap: replacing a settings toast keeps its first Undo, so Undo goes back to the value before the first change.
 *
 * @example
 * ```ts
 * showToast({ key: `remove-torrent-${id}`, text: "Removed Frieren 05", hides: [`torrent-${id}`], undo: () => {}, commit: () => torrentRemove(id, false) });
 * ```
 */
export function showToast(input: ToastInput): number {
	const { key, tone = "info", hides, undo } = input;
	const old = useUndoStore.getState().toasts.find((one) => one.key === key);
	let keptUndo = undo;
	if (old) {
		drop(old.id);
		// A setting changed again: one toast, and its Undo still goes back to where it started.
		if (old.undo && !old.commit && !input.commit) keptUndo = old.undo;
		else finish(old);
	}
	const fallback = keptUndo ? currentSlice("ui").undoSeconds : NOTICE_SECONDS;
	const seconds = input.seconds === undefined ? fallback : input.seconds;
	const toast: Toast = { ...input, undo: keptUndo, id: nextId++, tone, seconds };
	setHidden(hides, true);
	useUndoStore.setState((state) => ({ toasts: [...state.toasts, toast] }));
	if (seconds !== null) arm(toast.id, seconds * 1000);
	return toast.id;
}

/**
 * Shows a settings change with an Undo that puts back the value it had before.
 *
 * @example
 * ```ts
 * offerUndo("downloads.limitDownKbps", "Download limit: 5 MB/s", () => patch({ limitDownKbps: previous }));
 * ```
 */
export function offerUndo(setting: string, text: string, undo: () => void): void {
	showToast({ key: `setting:${setting}`, text, undo });
}

/** Undo pressed: the change is taken back and its work never runs. */
export function undoToast(id: number): void {
	const toast = drop(id);
	if (!toast) return;
	toast.undo?.();
	setHidden(toast.hides, false);
}

/** Closed, or out of time: the work runs now. */
export function closeToast(id: number): void {
	const toast = drop(id);
	if (toast) finish(toast);
}

/** Takes a notice away without running anything, such as "Adding…" once the add needs a confirm. */
export function dismissToast(key: string): void {
	const toast = useUndoStore.getState().toasts.find((one) => one.key === key);
	if (toast && !toast.commit) drop(toast.id);
}

/** The newest toast that can still be undone, for Ctrl+Z. */
export function undoLatest(): boolean {
	const toast = [...useUndoStore.getState().toasts].reverse().find((one) => one.undo);
	if (!toast) return false;
	undoToast(toast.id);
	return true;
}

/** While the user reads or reaches for Undo, nothing runs out. */
export function holdToasts(held: boolean): void {
	if (useUndoStore.getState().held === held) return;
	useUndoStore.setState({ held });
	for (const [id, timer] of timers) {
		if (held) {
			if (timer.handle !== null) window.clearTimeout(timer.handle);
			timers.set(id, { handle: null, deadline: timer.deadline, left: Math.max(0, timer.deadline - Date.now()) });
		} else {
			arm(id, timer.left);
		}
	}
}

/** The window is going away: every waiting delete runs now rather than never. */
export function flushToasts(): void {
	for (const toast of useUndoStore.getState().toasts) closeToast(toast.id);
}

/**
 * The keys lists should leave out right now.
 *
 * @example
 * ```ts
 * const hidden = useHiddenKeys();
 * const rows = torrents.filter((row) => !hidden.has(`torrent-${row.id}`));
 * ```
 */
export function useHiddenKeys(): ReadonlySet<string> {
	return useUndoStore((state) => state.hidden);
}
