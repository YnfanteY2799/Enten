import { byBest, covers, hasQuality, isPack, seriesReleasesOptions, unitReleasesOptions, type Release } from "./releases.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";

/** Sources are asked for this many numbers at a time. */
const LANES = 2;
/** From here on one pack is better than a download for each. */
const PACK_FROM = 8;

export type MissingWay = "single" | "pack";
export type MissingRow = { unit: Unit; release: Release | null };

export type MissingPlan = {
	way: MissingWay;
	setWay: (way: MissingWay) => void;
	/** The pack that has the most of what is missing, and how much that is. */
	pack: { release: Release; holds: number } | null;
	/** Filler and recaps among what is missing, and whether they are in the list too (F27). */
	aside: { count: number; on: boolean; set: (on: boolean) => void };
	/** What was found so far, in order. */
	rows: ReadonlyArray<MissingRow>;
	looking: boolean;
	total: number;
};

/** The pack that holds the most of `units`. A pack nobody shares is no use. */
function bestPack(releases: ReadonlyArray<Release>, units: ReadonlyArray<Unit>): MissingPlan["pack"] {
	let best: MissingPlan["pack"] = null;
	for (const release of releases.filter((one) => isPack(one) && (one.hit.seeders ?? 1) > 0).sort(byBest)) {
		const holds = units.filter((unit) => covers(release, unit, false)).length;
		if (holds > (best?.holds ?? 1)) best = { release, holds };
	}
	return best;
}

/**
 * One release for each unit. The group that has the most of them goes first, so a season does not end up in six styles.
 *
 * @example
 * ```ts
 * pickReleases([{ unit, releases }]); // [{ unit, release }]
 * ```
 */
export function pickReleases(found: ReadonlyArray<{ unit: Unit; releases: ReadonlyArray<Release> }>): Array<MissingRow> {
	const usable = found.map(({ unit, releases }) => ({ unit, releases: releases.filter((one) => !isPack(one) && one.hit.seeders !== 0) }));
	const counts = new Map<string, number>();
	for (const { releases } of usable)
		for (const group of new Set(releases.flatMap(({ parsed }) => (parsed.group ? [parsed.group] : [])))) counts.set(group, (counts.get(group) ?? 0) + 1);
	const order = [...counts].sort((a, b) => b[1] - a[1]).map(([group]) => group);
	return usable.map(({ unit, releases }) => {
		const same = order.map((group) => releases.find(({ parsed }) => parsed.group === group)).find(Boolean);
		return { unit, release: same ?? releases[0] ?? null };
	});
}

/**
 * What *Get missing* would get: one release for each unit, or one pack. It looks only while the dialog is open. `only`: these units instead
 * of all that is missing.
 *
 * @example
 * ```ts
 * const plan = useMissingPlan(page, open);
 * ```
 */
export default function useMissingPlan(page: SeriesPageModel, open: boolean, only: ReadonlyArray<Unit> | null = null): MissingPlan {
	const { detail, missing, aside, quality, seriesReleases, onlySources } = page;

	// State
	const [asked, setAsked] = useState<{ all: ReadonlyArray<Unit>; aside: ReadonlySet<number> }>({ all: [], aside: new Set() });
	const [withAside, setWithAside] = useState<boolean>(false);
	const [found, setFound] = useState<ReadonlyMap<number, ReadonlyArray<Release>>>(new Map());
	const [chosen, setChosen] = useState<MissingWay | null>(null);

	// Hooks
	const client = useQueryClient();

	// Memoized Constants
	const units = useMemo(() => (withAside ? asked.all : asked.all.filter(({ id }) => !asked.aside.has(id))), [asked, withAside]);
	const pack = useMemo(
		() =>
			bestPack(
				seriesReleases.filter((release) => hasQuality(release, quality)),
				units,
			),
		[seriesReleases, quality, units],
	);
	const rows = useMemo(
		() =>
			pickReleases(
				units.flatMap((unit) => {
					const releases = found.get(unit.id);
					if (!releases) return [];
					const wanted = releases.filter((release) => hasQuality(release, quality));
					return [{ unit, releases: wanted.length > 0 ? wanted : releases }];
				}),
			),
		[units, found, quality],
	);

	// Constants
	const way = pack ? (chosen ?? (units.length >= PACK_FROM && pack.holds >= units.length * 0.9 ? "pack" : "single")) : "single";

	// Memoized Functions
	const readMissing = useEffectEvent((): void => {
		const wanted = new Set(missing);
		setAsked(
			only
				? { all: only, aside: new Set() }
				: { all: page.units.filter((unit) => wanted.has(unit) || aside.includes(unit)), aside: new Set(aside.map(({ id }) => id)) },
		);
		setWithAside(aside.some((unit) => wanted.has(unit)));
		setFound(new Map());
		setChosen(null);
	});

	/** One event for the whole search: the facts of the series may refresh meanwhile; the questions stay the same. */
	const search = useEffectEvent((isStale: () => boolean): void => {
		const waiting = [...units];
		async function lane(): Promise<void> {
			for (let unit = waiting.shift(); unit && !isStale(); unit = waiting.shift()) {
				const { id } = unit;
				const releases = await client.fetchQuery(unitReleasesOptions(client, detail, unit, onlySources)).catch(() => []);
				if (!isStale()) setFound((prev) => new Map(prev).set(id, releases));
			}
		}
		// The series' own search first: it answers for most of them, and both lanes wait for it.
		void client
			.fetchQuery(seriesReleasesOptions(detail, onlySources))
			.catch(() => [])
			.then(() => Promise.all(Array.from({ length: LANES }, lane)));
	});

	// Effects
	// What is missing is read once, when it opens: the list must not change under the pointer as downloads start.
	useEffect(() => {
		if (open) readMissing();
	}, [open]);

	useEffect(() => {
		if (!open || way !== "single" || units.length === 0) return;
		let stopped = false;
		search(() => stopped);
		return (): void => {
			stopped = true;
		};
	}, [open, way, units]);

	return {
		way,
		setWay: setChosen,
		aside: { count: asked.aside.size, on: withAside, set: setWithAside },
		pack,
		rows,
		total: units.length,
		looking: way === "single" && rows.length < units.length,
	};
}
