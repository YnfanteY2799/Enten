import { create } from "zustand";

const KEY = "enten.lastVisit";

/** Away this long and coming back is a return. */
const AWAY_MS = 3 * 86_400_000;
/** A break this long ends the welcome: by then you are back. */
const SETTLED_MS = 10 * 60_000;

/** `returned`: you came back to Enten after a few days, and have not left it for a while since. */
export const useVisitStore = create<{ returned: boolean }>(() => ({ returned: false }));

function lastSeen(): number {
	try {
		return Number(localStorage.getItem(KEY));
	} catch {
		return 0;
	}
}

function markSeen(): void {
	try {
		localStorage.setItem(KEY, String(Date.now()));
	} catch {
		/* ignore quota / private mode */
	}
}

function arrive(): void {
	// A first visit has no last one, so it is not a return.
	const last = lastSeen() || Date.now();
	const gap = Date.now() - last;
	if (gap >= SETTLED_MS) useVisitStore.setState({ returned: gap >= AWAY_MS });
	markSeen();
}

/**
 * Notes when you leave Enten and when you come back. Call once, before the first render.
 *
 * Trap: it goes by focus and not by launch. Enten can start with the system, or sit in the tray for days, with nobody there.
 */
export function installVisitWatch(): void {
	if (document.hasFocus()) arrive();
	window.addEventListener("focus", arrive);
	window.addEventListener("blur", markSeen);
	window.addEventListener("pagehide", () => {
		if (document.hasFocus()) markSeen();
	});
}
