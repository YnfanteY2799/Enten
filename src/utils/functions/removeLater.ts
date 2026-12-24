import { showToast } from "@/stores/undoStore.ts";

type RemoveLater = {
	/** `torrent-5`: names the toast, and is the key lists leave out while it waits. More rows go in `hides`. */
	key: string;
	hides?: ReadonlyArray<string>;
	/** "Removed Dandadan · E19". */
	text: string;
	remove: () => Promise<unknown>;
	/** Takes the rows out of what the page has, so they do not show again for a moment once they are no longer hidden. */
	forget: () => Promise<void> | void;
	/** What to say when the remove fails. The rows come back. */
	failed: (cause: unknown) => string;
	/** A second button on the toast, such as *Move titles* (F87). It runs instead of the remove only if it undoes the toast itself. */
	action?: { label: string; run: () => void };
};

/**
 * Removes something the undo way (F170, D-73): it leaves the page now and is removed for real once the toast runs out,
 * or is closed. Undo brings it back and nothing is removed. Returns the toast's id, for an `action` that undoes it.
 *
 * @example
 * ```ts
 * removeLater({ key: `torrent-${id}`, text: t("undo.removed", { name }), remove: () => torrentRemove(id, false), forget, failed });
 * ```
 */
export function removeLater({ key, hides = [key], text, remove, forget, failed, action }: RemoveLater): number {
	return showToast({
		key: `remove:${key}`,
		text,
		hides,
		action,
		undo: () => undefined,
		commit: async () => {
			try {
				await remove();
				await forget();
			} catch (cause) {
				showToast({ key: `remove-failed:${key}`, tone: "error", text: failed(cause) });
			}
		},
	});
}
