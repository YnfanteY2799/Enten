import { QUIET_AFTER_MS, RIVER_WINDOW_MS } from "./river.ts";
import { useTransfersStore, type ThroughputSample } from "@/stores/transfersStore.ts";
import { BYTES_PER_MB, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { isResting } from "@/utils/functions/rest.ts";
import { useEffect, useState } from "react";

export type Throughput = {
	/** Oldest first, a little over a minute. */
	samples: ReadonlyArray<ThroughputSample>;
	downloadBps: number;
	uploadBps: number;
	peers: number;
	/** The fastest download of the last minute. */
	peakBps: number;
};

const TICK_MS = 1_000;

/** The browser preview has no engine, so it gets a minute of made-up weather. */
function demoSamples(now: number): Array<ThroughputSample> {
	const second = Math.floor(now / TICK_MS);
	return Array.from({ length: 66 }, (_, index) => {
		const s = second - 65 + index;
		return {
			at: s * TICK_MS,
			downloadBps: (18 + 4 * Math.sin(s / 7) + 1.5 * Math.sin(s * 1.9)) * BYTES_PER_MB,
			uploadBps: (0.9 + 0.2 * Math.sin(s / 5)) * BYTES_PER_MB,
			peers: 310,
		};
	});
}

/**
 * The engine's total speed now, and over the last minute.
 *
 * Trap: the engine stops sending stats once nothing is active, so the hook keeps its own one-second clock.
 * Without it the last speed would stay on screen forever.
 *
 * Trap: that clock only draws while a report is young enough to be on the chart. After that every number here is zero until the next
 * report, which draws by itself, so a page with nothing running is left alone.
 *
 * @example
 * ```ts
 * const { samples, downloadBps, peakBps } = useThroughput();
 * ```
 */
export default function useThroughput(): Throughput {
	// State
	const [now, setNow] = useState<number>(() => Date.now());

	// Hooks
	const live = useTransfersStore((state) => state.throughput);

	// Constants
	const samples = isTauriRuntime() ? live : demoSamples(now);
	const last = samples[samples.length - 1];
	const current = last !== undefined && now - last.at < QUIET_AFTER_MS ? last : null;
	const peakBps = samples.reduce((peak, sample) => (now - sample.at <= RIVER_WINDOW_MS ? Math.max(peak, sample.downloadBps) : peak), 0);

	// Effects
	useEffect(() => {
		const id = window.setInterval((): void => {
			if (isResting()) return;
			const reports = useTransfersStore.getState().throughput;
			const newest = reports[reports.length - 1];
			// One tick past the chart's width, so the last report is seen to leave it.
			const quiet = newest === undefined || Date.now() - newest.at > RIVER_WINDOW_MS + TICK_MS;
			if (!quiet || !isTauriRuntime()) setNow(Date.now());
		}, TICK_MS);
		return (): void => window.clearInterval(id);
	}, []);

	return { samples, downloadBps: current?.downloadBps ?? 0, uploadBps: current?.uploadBps ?? 0, peers: current?.peers ?? 0, peakBps };
}
