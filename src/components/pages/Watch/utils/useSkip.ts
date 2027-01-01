import { skipMarkAnswer, skipMarksFind, type SkipMark } from "@/api/Player/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, useState } from "react";
import { showToast } from "@/stores/undoStore.ts";
import { useMotionValueEvent } from "motion/react";

import type { Live } from "./useLive.ts";

/** With less than this to go there is nothing worth skipping. */
const WORTH_S = 2;

export type Skip = {
	/** Not `confirmed`: first the user is asked whether it is one. */
	mark: SkipMark | null;
	/** Over it. That also answers yes. */
	skip: () => void;
	/** It is none. */
	refuse: () => void;
};

function nameOf({ type, startS }: SkipMark): string {
	return `${type}-${String(startS)}`;
}

/**
 * The part that plays now and can be skipped (F42). With `player.skip.mode` on *auto* it is skipped by itself, with an Undo. When the file does
 * not say where they are, Enten looks for them. `leaveEnding`: the next episode starts there, so the ending is not skipped too.
 *
 * @example
 * ```tsx
 * const { mark, skip, refuse } = useSkip(watch, takesEnding);
 * {mark && <SkipOffer mark={mark} onSkip={skip} onRefuse={refuse} />}
 * ```
 */
export default function useSkip({ state, position, seek }: Live, leaveEnding = false): Skip {
	// Refs
	/** Brought back with Undo: watched this time. */
	const wanted = useRef<Set<string>>(new Set());

	// State
	const [mark, setMark] = useState<SkipMark | null>(null);

	// Hooks
	const t = useT();
	const { value: prefs } = useSettingsSlice("player.skip");
	const incognito = useSessionStore((session) => session.incognito);

	// Constants
	const { durationS, marks = [], paused = true, unitId = null } = state ?? {};
	const asks = prefs.aniskip && !incognito;
	const skipped = new Set(prefs.types);
	const looks = prefs.mode !== "off" && (prefs.detect || asks);

	// Functions
	function over(one: SkipMark): void {
		// Never past the end: the last picture stays, and the episode counts as watched.
		seek(durationS ? Math.min(one.endS, durationS - 0.2) : one.endS);
		setMark(null);
	}

	function answer({ type }: SkipMark, yes: boolean | null): void {
		if (unitId === null) return;
		// The page hears of the new marks with `enten:watch`.
		skipMarkAnswer(unitId, type, yes).catch((cause: unknown) => {
			showToast({ key: "watch-mark", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		});
	}

	// Dependant Hooks
	useMotionValueEvent(position, "change", (now) => {
		const here =
			prefs.mode === "off"
				? undefined
				: marks.find(({ type, startS, endS }) => !(leaveEnding && type === "ed") && skipped.has(type) && now >= startS && now < endS - WORTH_S);
		if (!here) {
			if (mark) setMark(null);
			return;
		}
		if (mark && nameOf(mark) === nameOf(here) && mark.confirmed === here.confirmed) return;
		setMark(here);
		if (!here.confirmed || prefs.mode !== "auto" || paused || wanted.current.has(nameOf(here))) return;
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

	// Effects
	useEffect(() => {
		// Without it the video plays as before, so nobody is told when it does not work.
		if (unitId !== null && looks && isTauriRuntime()) skipMarksFind(!asks).catch(() => undefined);
	}, [unitId, looks, asks]);

	return {
		mark,
		skip: () => {
			if (!mark) return;
			if (!mark.confirmed) answer(mark, true);
			over(mark);
		},
		refuse: () => {
			if (!mark) return;
			answer(mark, false);
			setMark(null);
			showToast({ key: "watch-mark", text: t("watch.found.refused"), undo: () => answer(mark, null) });
		},
	};
}
