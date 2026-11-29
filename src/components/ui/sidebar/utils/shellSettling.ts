type SettleListener = () => void;
type SettlingListener = (settling: boolean) => void;

const settledListeners = new Set<SettleListener>();
const settlingListeners = new Set<SettlingListener>();
let settling = false;

/** True while a pointer sidebar toggle is playing. */
export function isShellSettling(): boolean {
	return settling;
}

/**
 * Marks the shell as mid-toggle so the seasonal loop can pause and the frost
 * layer can drop backdrop-filter until the motion settles. The content column
 * keeps a fixed size; this flag is not needed by page canvases.
 */
export function setShellSettling(next: boolean): void {
	if (settling === next) return;
	settling = next;
	const shell = document.querySelector("[data-enten-shell]");
	if (shell instanceof HTMLElement) {
		if (next) shell.dataset.settling = "";
		else delete shell.dataset.settling;
	}
	for (const listener of settlingListeners) listener(next);
	if (!next) {
		for (const listener of settledListeners) listener();
	}
}

/** Fires on every settling change (true at toggle start, false when it finishes). */
export function onShellSettlingChange(listener: SettlingListener): () => void {
	settlingListeners.add(listener);
	return (): void => {
		settlingListeners.delete(listener);
	};
}

/** Fires once each time a toggle finishes. */
export function onShellSettled(listener: SettleListener): () => void {
	settledListeners.add(listener);
	return (): void => {
		settledListeners.delete(listener);
	};
}
