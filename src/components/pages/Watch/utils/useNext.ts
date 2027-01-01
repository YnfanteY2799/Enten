import { around, playable, type NextUp, type Playable } from "./episodes.ts";
import useQueue, { firstOf } from "@/components/session/utils/useQueue.ts";
import { seriesDetailOptions, type Queued, type SeriesDetail } from "@/api/Library/index.ts";
import { useQuery } from "@tanstack/react-query";

/** An episode of the play queue, as what comes next. */
function ofQueue({ fileId, kind, number, title, seriesId, series, cover }: Queued): NextUp | null {
	return fileId === null ? null : { file: { id: fileId, path: null }, kind, number, title, of: { seriesId, title: series, cover, queued: true } };
}

/** The special or the series whose place is after `from` and before `to`, when it is here and not watched (D-93). */
function between(detail: SeriesDetail | undefined, from: number, to: number): NextUp | null {
	const next = detail?.placed.find((one) => one.next !== null && one.after >= Math.floor(from) && one.after < to)?.next;
	if (!next || next.fileId === null) return null;
	const { fileId, kind, number, title, of } = next;
	return { file: { id: fileId, path: null }, kind, number, title, ...(of && { of: { ...of, cover: null } }) };
}

/** After the last one of an OVA: back to the series it goes in, to the first that was not watched. */
function goesBack(host: SeriesDetail["placedIn"], whole: SeriesDetail | undefined): NextUp | null {
	if (!host || !whole) return null;
	const after = playable(whole).find(({ number, progress, skipped }) => number > host.after && !progress?.completed && !skipped);
	return after ? { ...after, of: { ...host.series, cover: whole.series.cover } } : null;
}

/**
 * What plays after this file. `null`: there is nothing.
 *
 * First the play queue; then, in the same series, a special or an OVA whose place is here, or the next episode; and after a special or an OVA
 * the series goes on where it stopped for it. Only what is on this computer.
 *
 * The button *Next*, the key N, the media keys and auto-play (F43) all ask here, so what decides the order has one place.
 *
 * @example
 * ```ts
 * const next = useNext(units, state?.fileId ?? null, detail);
 * ```
 */
export default function useNext(units: ReadonlyArray<Playable>, fileId: number | null, detail?: SeriesDetail): NextUp | null {
	// Hooks
	const { queue } = useQueue();
	const host = detail?.placedIn ?? null;
	const { data: whole } = useQuery({ ...seriesDetailOptions("anime", host?.series.seriesId ?? 0), enabled: host !== null });

	const queued = firstOf(queue, fileId);
	if (queued) return ofQueue(queued);
	const { next } = around(units, fileId);
	const now = units.filter(({ file }) => file.id === fileId).pop();
	if (now) {
		const special = between(detail, now.number, next?.number ?? Number.POSITIVE_INFINITY);
		if (special ?? next) return special ?? next;
		return goesBack(host, whole);
	}
	// A special: the series goes on after its place.
	const mine = detail?.units.find(({ file }) => file?.id === fileId);
	const place = detail?.placed.find(({ unitId }) => unitId === mine?.id)?.after;
	return place === undefined || !mine ? null : (units.find(({ number, skipped }) => number > place && !skipped) ?? null);
}
