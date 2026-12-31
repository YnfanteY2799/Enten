import { NO_PACES, forgetPaces, keepPace, learned, minutesFor, readPaces, weightOf } from "./pace.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { sizeOf } from "./spreads.ts";

import type { ReaderPage } from "@/api/Reader/index.ts";

type PaceProps = {
	/** The setting. Off, and what was learned is forgotten. */
	on: boolean;
	/** Someone reads: nothing lies over the pages, and they do not turn by themselves. */
	reads: boolean;
	webtoon: boolean;
	pages: ReadonlyArray<ReaderPage>;
	/** The last page on the screen, from 0. */
	seen: number;
};

/**
 * How many minutes the rest of a chapter takes (F153). It learns from the time between two turns, for pages and for webtoons apart, and only this
 * computer knows. `null`: off, or it was not enough yet to say.
 *
 * @example
 * ```ts
 * const minutes = usePace({ on: prefs.timeEstimate, reads: true, webtoon: false, pages, seen });
 * ```
 */
export default function usePace({ on, reads, webtoon, pages, seen }: PaceProps): number | null {
	// Refs
	/** Since when this page is on the screen. `null`: nobody knows. */
	const since = useRef<{ page: number; at: number } | null>(null);

	// State
	const [paces, setPaces] = useState(readPaces);

	// Constants
	const pace = webtoon ? paces.webtoon : paces.paged;
	const left = pages.slice(seen + 1).reduce((sum, page) => sum + weightOf(sizeOf(page), webtoon), 0);

	// Functions
	function learn(): void {
		const now = performance.now();
		const before = since.current;
		since.current = reads && on && !document.hidden ? { page: seen, at: now } : null;
		if (before === null || since.current === null || seen <= before.page) return;
		// What was on the screen until now.
		const read = pages.slice(before.page, seen);
		const weight = read.reduce((sum, page) => sum + weightOf(sizeOf(page), webtoon), 0);
		const next = learned(pace, { seconds: (now - before.at) / 1000, weight, pages: read.length }, webtoon);
		if (next === null) return;
		const kind = webtoon ? "webtoon" : "paged";
		keepPace(kind, next);
		setPaces((prev) => ({ ...prev, [kind]: next }));
	}

	// Memoized Functions
	const onTurn = useEffectEvent(learn);
	const onHide = useEffectEvent((): void => {
		since.current = document.hidden || !reads || !on ? null : { page: seen, at: performance.now() };
	});

	// Effects
	useEffect(() => {
		void seen;
		onTurn();
	}, [seen]);

	useEffect(() => {
		// Someone was away, or looked at something else: this page says nothing.
		void reads;
		void webtoon;
		onHide();
		document.addEventListener("visibilitychange", onHide);
		return (): void => document.removeEventListener("visibilitychange", onHide);
	}, [reads, webtoon]);

	useEffect(() => {
		if (on) return;
		forgetPaces();
		setPaces(NO_PACES);
	}, [on]);

	return on && pages.length > 0 && seen < pages.length - 1 ? minutesFor(left, pace) : null;
}
