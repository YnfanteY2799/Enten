import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { spotKey, type NovelPlace } from "./places.ts";
import useAutoRun from "../../utils/useAutoRun.ts";
import useLetterPace from "./useLetterPace.ts";

import type { Sitting } from "../../utils/useSitting.ts";
import type { Size } from "../../utils/spreads.ts";
import type { NovelViewRef } from "./view.ts";
import type { RefObject } from "react";

/** The speed of a webtoon is for a second. Text goes that far in ten: one reads it, and does not look at it. */
const SLOWER = 10;

type NovelRunOptions = {
	place: NovelPlace;
	/** Of the sitting: what was chosen for this book. */
	look: Sitting["look"];
	view: RefObject<NovelViewRef | null>;
	stage: Size;
	/** The end card shows. */
	ended: boolean;
	/** Something lies over the text. */
	covered: boolean;
	locked: boolean;
	/** Where one is, and where the chapter ends, in letters. */
	at: number;
	until: number;
	onTurn: () => void;
};

/** What goes by itself while one reads: the text that turns or glides (*auto*), and how many minutes of the chapter are left at this pace. */
export default function useNovelRun({ place, look: own, view, stage, ended, covered, locked, at, until, onTurn }: NovelRunOptions): {
	auto: ReturnType<typeof useAutoRun>;
	minutes: ReturnType<typeof useLetterPace>;
} {
	// Hooks
	const { value: prefs } = useSettingsSlice("reader");

	// Constants
	const pages = prefs.novel.flow === "pages";

	// Dependant Hooks
	const auto = useAutoRun({
		waits: covered,
		over: locked,
		speed: pages ? null : ((own.scrollSpeed ?? prefs.autoScrollSpeed) / 100 / SLOWER) * stage.height,
		seconds: own.turnSeconds ?? prefs.autoTurnSeconds,
		page: `${spotKey(place.last)} ${spotKey(place.spot)} ${String(ended)}`,
		glide: (by) => !ended && (view.current?.glide(by) ?? false),
		turn: () => {
			if (ended) return false;
			onTurn();
			return true;
		},
	});
	const minutes = useLetterPace({ on: prefs.timeEstimate, reads: !locked && !covered && !ended && !auto.running, at, left: Math.max(0, until - at) });

	return { auto, minutes };
}
