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
 * Marks the shell as mid-toggle, so the sidebar scene and the page ponds hold still until the motion settles.
 *
 * Trap: pause drawing only. Dropping the frost's `backdrop-filter` here saves nothing on the GPU, and the art
 * behind it snaps sharp on the click and soft again at the end.
 */
export function setShellSettling(next: boolean): void {
	if (settling === next) return;
	settling = next;
	for (const listener of settlingListeners) listener(next);

	if (!next) for (const listener of settledListeners) listener();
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
