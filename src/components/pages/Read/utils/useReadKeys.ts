import { isTaken } from "@/components/pages/Watch/utils/useWatchKeys.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useEffect, useEffectEvent } from "react";

export type ReadKeys = {
	/** The arrow at that side of the screen. `held`: the key repeats. */
	side: (side: "left" | "right", held: boolean) => void;
	/** Forward or back, whatever the direction. */
	step: (forward: boolean, held: boolean) => void;
	/** A little up or down. */
	nudge: (down: boolean) => void;
	end: (last: boolean) => void;
	chapter: (next: boolean) => void;
	/** Leave out what the book has not. */
	spreads?: () => void;
	mode: () => void;
	/** The chapter of a novel before or after this one. */
	section?: (next: boolean) => void;
	/** The size of the text. */
	larger?: (yes: boolean) => void;
	/** A bookmark here, or none. */
	mark?: () => void;
	/** Goes on by itself, or stops that. */
	auto: () => void;
	fullscreen: () => void;
	/** What all of them do. */
	help: () => void;
	escape: () => void;
	/** Tab: the bars come back, so there is something to go to. */
	wake: () => void;
};

/**
 * The keys of the reader: ← → turn the page as it looks on the screen, J and Space forward, K and Shift+Space back, ↑ ↓ a little, Home and End,
 * N and P the chapter after and before, D one or two pages, W paged or webtoon, A by itself, F, ? the list of them and Esc.
 * In a novel also [ ] the chapter of the book, + − the size of the text and B a bookmark.
 *
 * They rest while a dialog is open or Enten is locked. A slider that has the focus keeps its arrows.
 *
 * @example
 * ```ts
 * useReadKeys({ side, step, nudge, end, chapter, spreads, mode, auto, fullscreen, help, escape, wake });
 * ```
 */
export default function useReadKeys(keys: ReadKeys): void {
	// Memoized Functions
	const onKey = useEffectEvent((event: KeyboardEvent): void => {
		if (event.defaultPrevented || useSessionStore.getState().locked || isTaken(event)) return;
		if (document.querySelector("[role=dialog][data-open], [role=alertdialog][data-open]")) return;
		if (event.key === "Tab") keys.wake();
		const run = actionOf(event);
		if (!run) return;
		event.preventDefault();
		run();
	});

	// Functions
	function actionOf(event: KeyboardEvent): (() => void) | null {
		const { section, larger, mark } = keys;
		// Many keyboards have the brackets behind AltGr, which counts as Ctrl and Alt together.
		if (section && (event.key === "[" || event.key === "]")) return () => section(event.key === "]");
		if (event.altKey || event.metaKey || event.ctrlKey) return null;
		switch (event.key) {
			case " ":
				return () => keys.step(!event.shiftKey, event.repeat);
			case "PageDown":
				return () => keys.step(true, event.repeat);
			case "PageUp":
				return () => keys.step(false, event.repeat);
			case "ArrowLeft":
				return () => keys.side("left", event.repeat);
			case "ArrowRight":
				return () => keys.side("right", event.repeat);
			case "ArrowDown":
				return () => keys.nudge(true);
			case "ArrowUp":
				return () => keys.nudge(false);
			case "Home":
				return () => keys.end(false);
			case "End":
				return () => keys.end(true);
			case "+":
			case "=":
				return larger ? () => larger(true) : null;
			case "-":
			case "−":
				return larger ? () => larger(false) : null;
			case "?":
				return event.repeat ? null : keys.help;
			case "Escape":
				return event.repeat ? null : keys.escape;
			default:
				break;
		}
		const key = event.key.toLowerCase();
		if (key === "j") return () => keys.step(true, event.repeat);
		if (key === "k") return () => keys.step(false, event.repeat);
		if (event.repeat) return null;
		switch (key) {
			case "n":
				return () => keys.chapter(true);
			case "p":
				return () => keys.chapter(false);
			case "d":
				return keys.spreads ?? null;
			case "b":
				return mark ?? null;
			case "w":
				return keys.mode;
			case "a":
				return keys.auto;
			case "f":
				return keys.fullscreen;
			default:
				return null;
		}
	}

	// Effects
	useEffect(() => {
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, []);
}
