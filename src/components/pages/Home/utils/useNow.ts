import { useEffect, useState } from "react";

/**
 * The time, read again at every whole `step` of the clock: with a minute, it changes when the clock on the wall does.
 *
 * @example
 * ```ts
 * const now = useNow(60_000);
 * ```
 */
export default function useNow(step: number): number {
	// State
	const [now, setNow] = useState<number>(() => Date.now());

	// Effects
	useEffect(() => {
		// `now` starts the next wait: a computer that slept is right again after one tick.
		const id = window.setTimeout(() => setNow(Date.now()), step - (now % step) + 20);
		return (): void => window.clearTimeout(id);
	}, [now, step]);

	return now;
}
