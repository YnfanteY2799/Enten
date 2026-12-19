import { useEffect, useState } from "react";

const HISTORY_LEN = 60;
/** Blend toward the live sample so the brush does not stair-step every stats tick. */
const SMOOTH = 0.42;

/**
 * Rings the last minute of download speed samples (one push per distinct tick).
 *
 * Trap: depends only on `bps` — when the stats event stalls the brush freezes, which is correct.
 * Each push is lightly EMA-smoothed against the previous tip so the curve stays responsive but not jagged.
 */
export function useSpeedHistory(bps: number): Array<number> {
	// State
	const [samples, setSamples] = useState<Array<number>>(() => Array.from({ length: HISTORY_LEN }, () => 0));

	// Effects
	useEffect(() => {
		setSamples((prev) => {
			const last = prev[prev.length - 1] ?? 0;
			const live = Math.max(0, bps);
			const smoothed = last * (1 - SMOOTH) + live * SMOOTH;
			const next = prev.length >= HISTORY_LEN ? prev.slice(prev.length - HISTORY_LEN + 1) : [...prev];
			next.push(smoothed);
			while (next.length < HISTORY_LEN) next.unshift(0);
			return next;
		});
	}, [bps]);

	return samples;
}
