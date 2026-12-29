import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useMotionValueEvent } from "motion/react";

import type { SkipMark } from "@/api/Player/index.ts";
import type { Playable } from "./episodes.ts";
import type { Watch } from "./useWatch.ts";

/** What is left after an ending that is worth staying for. */
const SCENE_S = 20;
const TICK_MS = 250;

export type UpNext = {
	unit: Playable;
	/** Seconds until it starts by itself. `null`: only when it is asked to. */
	leftS: number | null;
	/** Nobody touched anything for several episodes. */
	asks: boolean;
};

export type AutoPlay = {
	card: UpNext | null;
	/** The ending belongs to the card, so there is no button to skip it. */
	takesEnding: boolean;
	play: () => void;
	/** This one stays until its end. */
	cancel: () => void;
	/** Someone is there. */
	present: () => void;
};

/** Where the last part begins: the ending, when nothing worth seeing comes after it. */
function lastPart(marks: ReadonlyArray<SkipMark>, durationS: number): SkipMark | null {
	return marks.find(({ type, startS, endS }) => type === "ed" && startS > durationS / 2 && endS >= durationS - SCENE_S) ?? null;
}

/**
 * The next episode by itself (F43): at the ending a card counts down, or, without one, right at the end. After some episodes in a row that
 * nobody touched it asks first.
 *
 * @example
 * ```ts
 * const { card, play, cancel } = useAutoPlay(watch, next, openUnit);
 * ```
 */
export default function useAutoPlay({ state, position, act }: Watch, next: Playable | null, open: (unit: Playable) => void): AutoPlay {
	// Refs
	/** The file that was left already. The page still shows it until the next one is open. */
	const gone = useRef<number | null>(null);

	// State
	const [file, setFile] = useState<number | null>(null);
	const [place, setPlace] = useState<"before" | "near">("before");
	const [leftS, setLeftS] = useState<number>(0);
	const [stays, setStays] = useState<boolean>(false);

	// Hooks
	const { value: prefs } = useSettingsSlice("player.autoplay");
	const { value: skip } = useSettingsSlice("player.skip");
	const alone = usePlayerStore((store) => store.alone);

	// Constants
	const { durationS = null, marks = [], paused = true, speed = 1, ended = false, fileId = null } = state ?? {};
	const ending = durationS !== null && skip.mode !== "off" && skip.types.includes("ed") ? lastPart(marks, durationS) : null;
	const takesEnding = prefs.enabled && next !== null && ending !== null;
	const asks = prefs.stillWatchingAfter > 0 && alone + 1 >= prefs.stillWatchingAfter;
	const counts = prefs.enabled && next !== null && (ended || place === "near") && !stays && !asks;

	// A new file starts from nothing.
	if (file !== fileId) {
		setFile(fileId);
		setPlace("before");
		setStays(false);
	}

	// Functions
	function where(now: number): typeof place {
		if (durationS === null || durationS <= 0) return "before";
		const from = ending ? ending.startS : durationS - prefs.countdownSec * speed;
		return now >= from ? "near" : "before";
	}

	function go(byItself: boolean): void {
		if (!next || (fileId !== null && gone.current === fileId)) return;
		gone.current = fileId;
		usePlayerStore.setState({ alone: byItself ? alone + 1 : 0 });
		act({ do: "finish" });
		open(next);
	}

	// Memoized Functions
	const step = useEffectEvent((): void => {
		if (ended) {
			go(true);
			return;
		}
		if (paused || durationS === null) return;
		const rest = Math.min(leftS - TICK_MS / 1000, (durationS - position.get()) / speed);
		setLeftS(rest);
		if (rest <= 0) go(true);
	});

	// Dependant Hooks
	useMotionValueEvent(position, "change", (now) => {
		const here = where(now);
		if (here === place) return;
		if (here === "before") setStays(false);
		if (place === "before") setLeftS(prefs.countdownSec);
		setPlace(here);
	});

	// Memoized Functions
	const opened = useEffectEvent((): void => {
		gone.current = null;
	});

	// Effects
	useEffect(() => {
		if (fileId !== null) opened();
	}, [fileId]);
	// Whoever leaves the player was there.
	useEffect(() => (): void => usePlayerStore.setState({ alone: 0 }), []);
	useEffect(() => {
		if (!counts) return;
		const timer = window.setInterval(step, TICK_MS);
		return (): void => window.clearInterval(timer);
	}, [counts]);

	// Constants
	const offers = next !== null && (ended || (place === "near" && prefs.enabled && !stays));

	return {
		takesEnding,
		play: () => go(false),
		cancel: () => setStays(true),
		present: () => {
			if (usePlayerStore.getState().alone > 0) usePlayerStore.setState({ alone: 0 });
		},
		card: offers ? { unit: next, asks: asks && prefs.enabled && !stays, leftS: counts ? Math.max(0, leftS) : null } : null,
	};
}
