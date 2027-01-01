import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useAutoRun from "./useAutoRun.ts";
import usePace from "./usePace.ts";

import type { Sitting } from "./useSitting.ts";
import type { BookPages } from "./usePages.ts";
import type { View } from "./view.ts";
import type { RefObject } from "react";

type ReaderRunOptions = {
	sitting: Sitting;
	book: BookPages;
	view: RefObject<View | null>;
	/** The end card shows. */
	ended: boolean;
	/** The end card lies over the strip. */
	covered: boolean;
	panelOpen: boolean;
	locked: boolean;
	onTurn: () => void;
};

/** What goes by itself while one reads: the pages that turn or glide (*auto*), and how many minutes are left at this pace. */
export default function useReaderRun({ sitting, book, view, ended, covered, panelOpen, locked, onTurn }: ReaderRunOptions): {
	auto: ReturnType<typeof useAutoRun>;
	minutes: ReturnType<typeof usePace>;
} {
	// Hooks
	const { value: prefs } = useSettingsSlice("reader");
	const { session, look, problem } = sitting;
	const { pages, at, moved, mode, index, seen, shows, stage, touch } = book;

	// Constants
	const paged = mode === "paged";

	// Dependant Hooks
	const auto = useAutoRun({
		waits: panelOpen || !shows,
		over: locked || session === null || problem !== null,
		speed: paged ? null : ((look.scrollSpeed ?? prefs.autoScrollSpeed) / 100) * stage.height,
		seconds: look.turnSeconds ?? prefs.autoTurnSeconds,
		page: `${String(index)} ${String(ended)}`,
		glide: (by) => {
			if (covered) return false;
			touch();
			return view.current?.glide(by) ?? false;
		},
		turn: () => {
			if (ended) return false;
			onTurn();
			return true;
		},
	});
	const minutes = usePace({
		on: prefs.timeEstimate,
		reads: session !== null && !locked && !panelOpen && !ended && !auto.running && shows,
		webtoon: !paged,
		pages: pages ?? [],
		page: at,
		moved,
		seen,
	});

	return { auto, minutes };
}
