import { useEffect, useEffectEvent, type Dispatch, type SetStateAction } from "react";
import { isTypingTarget } from "@/utils/functions/helpers.ts";
import { canPause, canResume, liveState } from "./index.ts";

import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";

type UseQueueKeysOptions = {
	/** The rows on screen, in order. */
	items: ReadonlyArray<Torrent>;
	torrents: ReadonlyArray<Torrent>;
	stats: Record<number, TorrentStats>;
	selectedId: number | null;
	onPause: (id: number) => void;
	onResume: (id: number) => void;
	onOpen: (id: number) => void;
	onSelect: Dispatch<SetStateAction<number | null>>;
};

/** The row `step` away from `current`, held at both ends. With nothing selected it starts from the end it moves away from. */
function neighbourId(items: ReadonlyArray<Torrent>, current: number | null, step: 1 | -1): number | null {
	const last = items.length - 1;
	const index = items.findIndex((row) => row.id === current);
	if (index < 0) return items[step === 1 ? 0 : last]?.id ?? null;
	return items[Math.min(last, Math.max(0, index + step))]?.id ?? null;
}

/** True when the focused element uses Space itself. The title of a row does not: there Space is the queue key. */
function usesSpace(target: EventTarget | null): boolean {
	return (
		target instanceof Element && !target.matches("[data-row-open]") && target.closest("button, a, [role='tab'], [role='switch'], [role='dialog']") !== null
	);
}

/**
 * Queue keys on the Downloads page: J / K move the selection, Space pauses or resumes it, Enter opens it.
 *
 * Trap: they listen on the window, so keys typed into a text field, pressed on a button, or used to move a row are left alone.
 *
 * @example
 * ```ts
 * useQueueKeys({ items, torrents, stats, selectedId, onSelect: setSelectedId, onPause, onResume, onOpen });
 * ```
 */
export default function useQueueKeys({ items, torrents, stats, selectedId, onPause, onResume, onOpen, onSelect }: UseQueueKeysOptions): void {
	// Memoized Functions
	const toggleSelected = useEffectEvent((event: KeyboardEvent): void => {
		const id = selectedId ?? items[0]?.id;
		if (id === undefined) return;
		event.preventDefault();
		const row = torrents.find((item) => item.id === id);
		if (!row) return;
		const state = liveState(row, stats[row.id]);
		if (canPause(state)) onPause(id);
		else if (canResume(row, state)) onResume(id);
	});

	const onKey = useEffectEvent((event: KeyboardEvent): void => {
		if (event.defaultPrevented || isTypingTarget(event.target) || items.length === 0) return;
		const key = event.key.toLowerCase();
		if (key === "j" || key === "k") {
			event.preventDefault();
			onSelect((prev) => neighbourId(items, prev, key === "j" ? 1 : -1));
			return;
		}
		if (event.key === " " && !usesSpace(event.target)) toggleSelected(event);
		// With the focus on a row, its title is a button and opens the row by itself.
		if (event.key === "Enter" && event.target === document.body && selectedId !== null) onOpen(selectedId);
	});

	// Effects
	useEffect(() => {
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, []);
}
