import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useMotionValueEvent } from "motion/react";

import type { SkipMark } from "@/api/Player/index.ts";
import type { NextUp } from "./episodes.ts";
import type { Live } from "./useLive.ts";

/** What is left after an ending that is worth staying for. */
const SCENE_S = 20;
const TICK_MS = 250;

export type UpNext = {
	unit: NextUp;
	/** An episode before it that is not here. Then it never starts by itself. */
	missing: number | null;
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
	return marks.find(({ type, startS, endS, confirmed }) => confirmed && type === "ed" && startS > durationS / 2 && endS >= durationS - SCENE_S) ?? null;
}

/**
 * What is done about the next one. `goes`: it starts by itself, and nobody said that this one stays. `asks`: first whether someone is there.
 * `here`: the last part plays.
 */
function planOf({ goes, asks, here, ended }: { goes: boolean; asks: boolean; here: boolean; ended: boolean }): {
	offers: boolean;
	counts: boolean;
	asks: boolean;
} {
	return { offers: ended || (here && goes), counts: goes && !asks && (ended || here), asks: asks && goes };
}

/**
 * The next episode by itself (F43): at the ending a card counts down, or, without one, right at the end. After some episodes in a row that
 * nobody touched it asks first. `missing`: an episode in between that is not here, so the card only offers what comes after it.
 *
 * @example
 * ```ts
 * const { card, play, cancel } = useAutoPlay(watch, next, missing, openUnit);
 * ```
 */
export default function useAutoPlay({ state, position, act }: Live, next: NextUp | null, missing: number | null, open: (unit: NextUp) => void): AutoPlay {
	// Refs
	/** The next one is on its way. This page still shows its file until then. */
	const gone = useRef<boolean>(false);

	// State
	const [place, setPlace] = useState<"before" | "near">("before");
	const [leftS, setLeftS] = useState<number>(0);
	const [stays, setStays] = useState<boolean>(false);

	// Hooks
	const { value: prefs } = useSettingsSlice("player.autoplay");
	const { value: skip } = useSettingsSlice("player.skip");
	const alone = usePlayerStore((store) => store.alone);
	const sleeps = usePlayerStore((store) => store.sleep === "episode");

	// Constants
	const { durationS = null, marks = [], paused = true, speed = 1, ended = false } = state ?? {};
	const ending = durationS !== null && skip.mode !== "off" && skip.types.includes("ed") ? lastPart(marks, durationS) : null;
	const itself = prefs.enabled && missing === null && !sleeps;
	const takesEnding = itself && next !== null && ending !== null;
	const asks = prefs.stillWatchingAfter > 0 && alone + 1 >= prefs.stillWatchingAfter;
	const plan = planOf({ goes: itself && !stays, asks, here: place === "near", ended });
	const counts = plan.counts && next !== null;

	// Functions
	function where(now: number): typeof place {
		if (durationS === null || durationS <= 0) return "before";
		const from = ending ? ending.startS : durationS - prefs.countdownSec * speed;
		return now >= from ? "near" : "before";
	}

	function go(byItself: boolean): void {
		if (!next || gone.current) return;
		gone.current = true;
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

	// Effects
	useEffect(
		() => (): void => {
			// Every episode is a page of its own. Whoever leaves the player for another page was there.
			const goesOn = window.location.hash.startsWith("#/Watch") || usePlayerStore.getState().mini !== null;
			if (!goesOn) usePlayerStore.setState({ alone: 0 });
		},
		[],
	);
	useEffect(() => {
		if (!counts) return;
		const timer = window.setInterval(step, TICK_MS);
		return (): void => window.clearInterval(timer);
	}, [counts]);

	return {
		takesEnding,
		play: () => go(false),
		cancel: () => setStays(true),
		present: () => {
			if (usePlayerStore.getState().alone > 0) usePlayerStore.setState({ alone: 0 });
		},
		card: plan.offers && next ? { unit: next, missing, asks: plan.asks, leftS: counts ? Math.max(0, leftS) : null } : null,
	};
}
