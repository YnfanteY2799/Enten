import { useSessionStore } from "@/stores/sessionStore.ts";
import { useEffect, useEffectEvent, useRef } from "react";

export type WatchKeys = {
	/** Space went down, and up again: a press, or it was held. */
	press: () => void;
	release: () => void;
	/** Seconds, forward or back. */
	jump: (by: number) => void;
	/** `held`: the key repeats. */
	louder: (by: number, held: boolean) => void;
	mute: () => void;
	voices: () => void;
	subtitles: () => void;
	/** Every line of them. */
	lines: () => void;
	fullscreen: () => void;
	next: () => void;
	pip: () => void;
	anime4k: () => void;
	/** The whole picture, or no black bars. */
	fill: () => void;
	faster: (yes: boolean) => void;
	chapter: (forward: boolean) => void;
	frame: (forward: boolean) => void;
	/** The subtitles come later or earlier. */
	later: (yes: boolean) => void;
	/** A, then B, then off. */
	loop: () => void;
	/** A picture of the moment. */
	still: () => void;
	/** The part for a clip begins or ends here. */
	mark: (end: "from" | "to") => void;
	/** What all of them do. */
	help: () => void;
	escape: () => void;
	/** Any of them: the controls come back. */
	wake: () => void;
};

/** What a key on a control of its own already does. */
export function isTaken(event: KeyboardEvent): boolean {
	const { target, key } = event;
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
	if (target instanceof HTMLInputElement) return target.type !== "range" || key.startsWith("Arrow");
	return (key === " " || key === "Enter") && target.closest("button, a, [role=radio], [role=switch]") !== null;
}

/**
 * The keys of the Watch page: Space (held: faster), ← → 10 s, ↑ ↓ volume, + − speed, Page Up and Down chapters, F, M, D clearer voices, C, T all the lines, N, P picture in picture, W fills the window, L repeat, comma and dot one picture, Z and X the subtitles, S a still, I and O a part for a clip, Ctrl+4, ? the list of them (`KeysPanel`) and Esc.
 *
 * They rest while a dialog is open or Enten is locked. A slider that has the focus keeps its arrows.
 *
 * @example
 * ```ts
 * useWatchKeys({ press, release, jump, louder, mute, voices, subtitles, lines, fullscreen, next, pip, anime4k, fill, faster, chapter, frame, later, loop, still, mark, help, escape, wake });
 * ```
 */
export default function useWatchKeys(keys: WatchKeys): void {
	// Refs
	/** Space went down here, and not on a button. */
	const pressed = useRef<boolean>(false);

	// Memoized Functions
	const onKey = useEffectEvent((event: KeyboardEvent): void => {
		if (event.defaultPrevented || useSessionStore.getState().locked || isTaken(event)) return;
		if (document.querySelector("[role=dialog][data-open], [role=alertdialog][data-open]")) return;
		const run = actionOf(event);
		if (!run) return;
		event.preventDefault();
		if (event.key === " ") pressed.current = true;
		run();
		keys.wake();
	});

	const onKeyUp = useEffectEvent((event: KeyboardEvent): void => {
		if (event.key !== " " || !pressed.current) return;
		pressed.current = false;
		event.preventDefault();
		keys.release();
	});

	// Functions
	function actionOf(event: KeyboardEvent): (() => void) | null {
		if (event.altKey || event.metaKey) return null;
		if (event.ctrlKey) return event.key === "4" ? keys.anime4k : null;
		switch (event.key) {
			case " ":
				return event.repeat ? null : keys.press;
			case "ArrowLeft":
				return () => keys.jump(-10);
			case "ArrowRight":
				return () => keys.jump(10);
			case "ArrowUp":
				return () => keys.louder(5, event.repeat);
			case "ArrowDown":
				return () => keys.louder(-5, event.repeat);
			case "PageUp":
				return () => keys.chapter(true);
			case "PageDown":
				return () => keys.chapter(false);
			case ",":
				return () => keys.frame(false);
			case ".":
				return () => keys.frame(true);
			case "z":
			case "Z":
				return () => keys.later(false);
			case "x":
			case "X":
				return () => keys.later(true);
			// Without Shift on the keyboards where + needs it.
			case "+":
			case "=":
				return () => keys.faster(true);
			case "-":
				return () => keys.faster(false);
			case "?":
				return event.repeat ? null : keys.help;
			case "Escape":
				return keys.escape;
			default:
				break;
		}
		if (event.repeat) return null;
		switch (event.key.toLowerCase()) {
			case "f":
				return keys.fullscreen;
			case "m":
				return keys.mute;
			case "c":
				return keys.subtitles;
			case "t":
				return keys.lines;
			case "n":
				return keys.next;
			case "p":
				return keys.pip;
			case "w":
				return keys.fill;
			case "d":
				return keys.voices;
			case "l":
				return keys.loop;
			case "s":
				return keys.still;
			case "i":
				return () => keys.mark("from");
			case "o":
				return () => keys.mark("to");
			default:
				return null;
		}
	}

	// Effects
	useEffect(() => {
		window.addEventListener("keydown", onKey);
		window.addEventListener("keyup", onKeyUp);
		return (): void => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("keyup", onKeyUp);
		};
	}, []);
}
