import { LIBRARY_KEY, librarySet, progressSet, seriesDetailOptions, unitsMarkUpto, type ListStatus, type LibraryItem } from "@/api/Library/index.ts";
import { hasQuality, seriesReleasesOptions, unitReleasesOptions, type Release, type ReleaseQuality } from "./releases.ts";
import useLibraryEdits, { type LibraryEdits } from "@/components/pages/Library/utils/useLibraryEdits.ts";
import useSearchGet, { type SearchGet } from "@/components/pages/Search/utils/useSearchGet.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { useTransfersStore } from "@/stores/transfersStore.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { waitingDone, withDone } from "@/components/pages/Library/utils/shelf.ts";
import { unitLabel } from "./words.ts";
import { useReducedMotion } from "motion/react";

import type { SeriesDetail, Unit, UnitKind, UnitState } from "@/api/Library/index.ts";

/** Everything the parts of the Series page share. */
export type SeriesPageModel = {
	detail: SeriesDetail;
	/** Its place in the library, or `null`, also while a remove waits for its undo. */
	item: LibraryItem | null;
	edits: LibraryEdits;
	/** *Edit* is open (`?edit=`). */
	editing: boolean;
	closeEditor: () => void;
	binning: LibraryItem | null;
	closeBin: () => void;
	bin: (item: LibraryItem) => Promise<void>;
	/** Adds it to the library with this status, or moves it. */
	setStatus: (status: ListStatus) => void;
	/** The episodes, chapters or volumes it is counted in, by number. */
	units: ReadonlyArray<Unit>;
	/** Volumes of a series counted in chapters. */
	volumes: ReadonlyArray<Unit>;
	specials: ReadonlyArray<Unit>;
	/** How many are watched or read. */
	done: number;
	/** The first that is out and not watched. */
	next: Unit | null;
	/** Out, not watched, not here, not on its way. */
	missing: ReadonlyArray<Unit>;
	/** The one the release picker is about. */
	selected: Unit | null;
	/** `show` scrolls the picker into view when it is not. */
	select: (unit: Unit, show?: boolean) => void;
	quality: ReleaseQuality;
	setQuality: (quality: ReleaseQuality) => void;
	/** Everything the sources list of the series: its packs come from here. */
	seriesReleases: ReadonlyArray<Release>;
	/** For the selected one, in the quality that is picked. */
	releases: ReadonlyArray<Release>;
	/** Before the quality filter. */
	allReleases: ReadonlyArray<Release>;
	releasesState: "off" | "asking" | "failed" | "ready";
	askAgain: () => void;
	get: SearchGet;
	/** Finds the best release of a unit and gets it. */
	getUnit: (unit: Unit) => Promise<void>;
	/** The unit `getUnit` is asking the sources about. */
	finding: number | null;
	setWatched: (unit: Unit, watched: boolean) => void;
	markUpto: (unit: Unit) => void;
};

const byNumber = (a: Unit, b: Unit): number => a.number - b.number;

/** What the page shows while *Mark up to here*, or a new count from *Edit*, can still be undone. */
function asWatched(unit: Unit): Unit {
	return unit.state === "watched" ? unit : { ...unit, state: "watched" };
}

/** What a unit is again once it is not watched any more. */
function backTo({ file, airedAt }: Unit): UnitState {
	if (file && !file.missing) return "on_disk";
	return airedAt !== null && airedAt > Date.now() ? "upcoming" : "missing";
}

/**
 * The state of the Series page: the units, which one is picked, its releases, and what can be done with them.
 *
 * The picked unit lives in the address (`?u=28`, and `&kind=volume` when it is not what the series is counted in), so other screens can link
 * to it.
 *
 * @example
 * ```ts
 * const page = useSeriesPage(detail);
 * ```
 */
export default function useSeriesPage(detail: SeriesDetail): SeriesPageModel {
	const { mode, counted, series, inLibrary } = detail;
	const seriesId = series.seriesId ?? 0;

	// Refs
	const transfersRef = useRef<string | null>(null);

	// State
	const [quality, setQuality] = useState<ReleaseQuality>("all");
	const [finding, setFinding] = useState<number | null>(null);

	// Hooks
	const { t } = useIntl();
	const reduced = Boolean(useReducedMotion());
	const client = useQueryClient();
	const hidden = useHiddenKeys();
	const [params, patchParams] = useUrlParams();
	const get = useSearchGet(mode, seriesId);
	const { edits, binning, closeBin, bin } = useLibraryEdits(mode);
	const { data: sources } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	// Changes when a download is added, removed or changes state, not with every percent.
	const transfers = useTransfersStore((state) =>
		[...state.torrents.map((one) => `t${one.id}${one.state}`), ...state.direct.map((one) => `d${one.id}${one.state}`)].join(),
	);

	// Memoized Constants
	const { queryKey } = seriesDetailOptions(mode, seriesId);
	const { units, volumes, specials } = useMemo(() => {
		const upto = detail.units.find((unit) => hidden.has(`upto-${unit.id}`));
		const done = waitingDone(hidden).get(seriesId);
		const sorted = [...detail.units].sort(byNumber);
		const first = done === undefined ? null : new Set(sorted.filter((unit) => unit.kind === counted).slice(0, done));
		const shown = sorted.map((unit) => {
			if (first && unit.kind === counted) {
				if (first.has(unit)) return asWatched(unit);
				return unit.state === "watched" ? { ...unit, state: backTo(unit) } : unit;
			}
			return upto && unit.kind === upto.kind && unit.number <= upto.number ? asWatched(unit) : unit;
		});
		const of = (kind: UnitKind): Array<Unit> => shown.filter((unit) => unit.kind === kind);
		return { units: of(counted), volumes: counted === "volume" ? [] : of("volume"), specials: of("special") };
	}, [detail.units, hidden, counted, seriesId]);

	// Constants
	const item = hidden.has(`series-${seriesId}`) || inLibrary === null ? null : withDone(inLibrary, waitingDone(hidden).get(seriesId));
	const next = units.find((unit) => unit.state !== "watched" && unit.state !== "upcoming") ?? null;
	const missing = units.filter((unit) => unit.state === "missing");
	const kind = params.get("kind") ?? counted;
	const number = params.get("u");
	const picked = number === null ? undefined : [...units, ...volumes, ...specials].find((unit) => unit.kind === kind && unit.number === Number(number));
	const selected = picked ?? next ?? units.filter((unit) => unit.state !== "upcoming").pop() ?? units[0] ?? null;
	const asks = isTauriRuntime() && (sources?.some((source) => source.enabled) ?? false);
	const forUnit = useQuery({
		...unitReleasesOptions(client, detail, selected ?? { kind: counted, number: 0, volume: null }),
		enabled: asks && selected !== null,
	});
	// A manga that still comes out has no known chapters: then the picker shows all there is.
	const forSeries = useQuery({ ...seriesReleasesOptions(detail), enabled: asks });
	const found = selected === null ? forSeries : forUnit;
	const allReleases = found.data ?? [];

	// Effects
	useEffect(() => {
		if (transfersRef.current !== null && transfersRef.current !== transfers)
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode, "series", seriesId] });
		transfersRef.current = transfers;
	}, [transfers, client, mode, seriesId]);

	// Functions
	function select(unit: Unit, show = false): void {
		patchParams({ u: String(unit.number), kind: unit.kind === counted ? null : unit.kind });
		if (!show) return;
		const picker = document.getElementById("series-releases");
		const box = picker?.getBoundingClientRect();
		if (picker && box && (box.top < 0 || box.top > window.innerHeight * 0.7)) picker.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
	}

	function askAgain(): void {
		void forSeries.refetch().then(() => (selected === null ? undefined : forUnit.refetch()));
	}

	function failed(cause: unknown): void {
		showToast({
			key: "series-edit",
			tone: "error",
			text: t("library.edit.failed", { name: series.title, error: ipcMessage(cause, t("undo.failed")) }),
		});
	}

	async function reload(): Promise<void> {
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	async function getUnit(unit: Unit): Promise<void> {
		if (finding !== null) return;
		select(unit);
		if (!asks) {
			select(unit, true);
			return;
		}
		setFinding(unit.id);
		try {
			const list = await client.fetchQuery(unitReleasesOptions(client, detail, unit));
			const best = list.find((release) => hasQuality(release, quality)) ?? list[0];
			if (best) await get.start(best.hit, best.key);
			else showToast({ key: "series-get", text: t("series.get.none", { unit: unitLabel(unit, t) }) });
		} catch (cause) {
			showToast({ key: "series-get", tone: "error", text: ipcMessage(cause, t("series.releases.failed")) });
		} finally {
			setFinding(null);
		}
	}

	async function setStatus(status: ListStatus): Promise<void> {
		if (item) {
			edits.setStatus(item, status);
			return;
		}
		try {
			const added = await librarySet(seriesId, { status });
			client.setQueryData(queryKey, (prev) => prev && { ...prev, inLibrary: added });
			showToast({
				key: `status-${seriesId}`,
				tone: "done",
				text: t("library.edit.moved", { name: series.title, status: t(`library.status.${status}`, { mode }) }),
			});
			await reload();
		} catch (cause) {
			failed(cause);
		}
	}

	async function saveWatched(unit: Unit, watched: boolean): Promise<void> {
		const state: UnitState = watched ? "watched" : backTo(unit);
		client.setQueryData(queryKey, (prev) => prev && { ...prev, units: prev.units.map((one) => (one.id === unit.id ? { ...one, state } : one)) });
		try {
			await progressSet(unit.id, watched ? { fraction: 1, completed: true } : { fraction: 0, completed: false });
		} catch (cause) {
			failed(cause);
		}
		await reload();
	}

	function setWatched(unit: Unit, watched: boolean): void {
		void saveWatched(unit, watched);
		const { progress } = unit;
		showToast({
			key: `unit-${unit.id}`,
			text: t(watched ? "series.mark.did" : "series.mark.undid", { mode, unit: unitLabel(unit, t) }),
			undo: () =>
				void progressSet(unit.id, progress ? { fraction: progress.fraction, completed: progress.completed } : { fraction: 0, completed: false }).then(
					reload,
					failed,
				),
		});
	}

	function markUpto(unit: Unit): void {
		showToast({
			key: `upto-${seriesId}`,
			text: t("series.upto.did", { mode, unit: unitLabel(unit, t) }),
			hides: [`upto-${unit.id}`],
			undo: () => undefined,
			commit: async () => {
				await unitsMarkUpto(unit.id).catch(failed);
				await reload();
			},
		});
	}

	return {
		detail,
		item,
		edits,
		editing: params.get("edit") !== null,
		closeEditor: () => patchParams({ edit: null }),
		binning,
		closeBin,
		bin,
		setStatus: (status) => void setStatus(status),
		units,
		volumes,
		specials,
		next,
		missing,
		selected,
		select,
		quality,
		setQuality,
		askAgain,
		allReleases,
		seriesReleases: forSeries.data ?? [],
		releases: allReleases.filter((release) => hasQuality(release, quality)),
		releasesState: !asks ? "off" : found.isError ? "failed" : found.isPending ? "asking" : "ready",
		get,
		getUnit,
		finding,
		setWatched,
		markUpto,
		done: units.filter((unit) => unit.state === "watched").length,
	};
}
