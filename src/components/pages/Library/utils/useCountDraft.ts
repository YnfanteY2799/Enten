import { useEffect, useEffectEvent, useRef, useState } from "react";

/** Pressing + five times is one change. */
const SETTLE_MS = 900;

export type CountDraft = {
	/** What is shown: the draft, else the saved count. */
	value: number;
	setDraft: (count: number) => void;
	/** Saves it now, as when the field is left. */
	save: () => void;
};

/**
 * A count that is pressed or typed: one change once the pressing stops, so its Undo goes back to where it started.
 *
 * @example
 * ```ts
 * const { value, setDraft, save } = useCountDraft(item.done, (done) => edits.setDone(item, done));
 * ```
 */
export default function useCountDraft(done: number, onSave: (done: number) => void): CountDraft {
	// Refs
	const timerRef = useRef<number | undefined>(undefined);

	// State
	const [draft, setDraft] = useState<number | null>(null);

	// Functions
	function save(): void {
		window.clearTimeout(timerRef.current);
		if (draft === null) return;
		setDraft(null);
		if (draft !== done) onSave(draft);
	}

	// Effects
	const settle = useEffectEvent(save);
	useEffect(() => {
		if (draft === null) return undefined;
		timerRef.current = window.setTimeout(() => settle(), SETTLE_MS);
		return (): void => window.clearTimeout(timerRef.current);
	}, [draft]);

	return { value: draft ?? done, setDraft, save };
}
