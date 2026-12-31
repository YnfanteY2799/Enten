import { NO_PACES, forgetPaces, keepPace, learnedLetters, minutesFor, readPaces } from "../../utils/pace.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";

type LetterPaceProps = {
	/** The setting. Off, and what was learned is forgotten. */
	on: boolean;
	/** Someone reads: nothing lies over the text, and it does not go on by itself. */
	reads: boolean;
	/** How many letters come before the screen. */
	at: number;
	/** How many are left in the chapter. */
	left: number;
};

/**
 * How many minutes the rest of the chapter of a novel takes (F153), learned in letters and apart from the pages of a manga. `null`: off, or it was
 * not enough yet to say.
 *
 * @example
 * ```ts
 * const minutes = useLetterPace({ on: prefs.timeEstimate, reads: true, at: 12_000, left: 4_000 });
 * ```
 */
export default function useLetterPace({ on, reads, at, left }: LetterPaceProps): number | null {
	// Refs
	/** What was read since then says how fast it goes. `null`: nobody reads. */
	const since = useRef<{ at: number; time: number } | null>(null);

	// State
	const [paces, setPaces] = useState(readPaces);

	// Functions
	function begin(): void {
		since.current = reads && on && !document.hidden ? { at, time: performance.now() } : null;
	}

	function learn(): void {
		if (since.current === null) {
			begin();
			return;
		}
		const next = learnedLetters(paces.novel, { seconds: (performance.now() - since.current.time) / 1000, letters: at - since.current.at });
		if (next === "wait") return;
		begin();
		if (next === "skip") return;
		keepPace("novel", next);
		setPaces((prev) => ({ ...prev, novel: next }));
	}

	// Memoized Functions
	const onMove = useEffectEvent(learn);
	const onBegin = useEffectEvent(begin);

	// Effects
	useEffect(() => {
		void at;
		onMove();
	}, [at]);

	useEffect(() => {
		// Someone was away, or looked at something else.
		void reads;
		const again = (): void => onBegin();
		again();
		document.addEventListener("visibilitychange", again);
		return (): void => document.removeEventListener("visibilitychange", again);
	}, [reads]);

	useEffect(() => {
		if (on) return;
		forgetPaces();
		setPaces(NO_PACES);
	}, [on]);

	return on && left > 0 ? minutesFor(left / 1000, paces.novel) : null;
}
