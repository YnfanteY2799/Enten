import { useMotionValueEvent } from "motion/react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useRef, useState } from "react";

import type { SkipMark } from "@/api/Player/index.ts";
import type { Watch } from "./useWatch.ts";

/** With less than this to go there is nothing worth skipping. */
const WORTH_S = 2;

function nameOf({ type, startS }: SkipMark): string {
	return `${type}-${String(startS)}`;
}

/**
 * The part that plays now and can be skipped (F42). With `player.skip.mode` on *auto* it is skipped by itself, with an Undo.
 * `leaveEnding`: the next episode starts there, so the ending is not skipped too.
 *
 * @example
 * ```tsx
 * const { mark, skip } = useSkip(watch, takesEnding);
 * {mark && <button type="button" onClick={skip}>Skip opening</button>}
 * ```
 */
export default function useSkip({ state, position, seek }: Watch, leaveEnding = false): { mark: SkipMark | null; skip: () => void } {
	// Refs
	/** Brought back with Undo: watched this time. */
	const wanted = useRef<Set<string>>(new Set());

	// State
	const [mark, setMark] = useState<SkipMark | null>(null);

	// Hooks
	const t = useT();
	const { value: prefs } = useSettingsSlice("player.skip");

	// Constants
	const { durationS, marks = [], paused = true } = state ?? {};

	// Functions
	function over(one: SkipMark): void {
		// Never past the end: the last picture stays, and the episode counts as watched.
		seek(durationS ? Math.min(one.endS, durationS - 0.2) : one.endS);
		setMark(null);
	}

	// Dependant Hooks
	useMotionValueEvent(position, "change", (now) => {
		const here =
			prefs.mode === "off"
				? undefined
				: marks.find(({ type, startS, endS }) => !(leaveEnding && type === "ed") && prefs.types.includes(type) && now >= startS && now < endS - WORTH_S);
		if (!here) {
			if (mark) setMark(null);
			return;
		}
		if (mark && nameOf(mark) === nameOf(here)) return;
		setMark(here);
		if (prefs.mode !== "auto" || paused || wanted.current.has(nameOf(here))) return;
		over(here);
		showToast({
			key: "watch-skip",
			text: t("watch.skipped", { type: here.type }),
			undo: () => {
				wanted.current.add(nameOf(here));
				seek(now);
			},
		});
	});

	return { mark, skip: () => mark && over(mark) };
}
