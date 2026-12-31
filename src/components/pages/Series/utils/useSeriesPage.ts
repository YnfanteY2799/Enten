import {
	LIBRARY_KEY,
	librarySet,
	progressSet,
	seriesDetailOptions,
	unitsMarkUpto,
	unitsSetDone,
	type ListStatus,
	type LibraryItem,
} from "@/api/Library/index.ts";
import { hasQuality, RELEASES_KEY, seriesReleasesOptions, unitReleasesOptions, type Release, type ReleaseQuality } from "./releases.ts";
import useLibraryEdits, { type LibraryEdits } from "@/components/pages/Library/utils/useLibraryEdits.ts";
import useSearchGet, { type SearchGet } from "@/components/pages/Search/utils/useSearchGet.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { useTransfersStore } from "@/stores/transfersStore.ts";
import { isCancelledError, useQuery, useQueryClient } from "@tanstack/react-query";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { isAsked } from "@/components/pages/Sources/utils/index.ts";
import { readIds, writeIds } from "@/utils/functions/flags.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { waitingDone, withDone } from "@/components/pages/Library/utils/shelf.ts";
import { languageOf, pickSubtitles, wholePairs } from "./subtitles.ts";
import { matchSubtitles, type SubtitlePick } from "./season.ts";
import { takeSubtitles } from "@/stores/addStore.ts";
import { unitLabel } from "./words.ts";
import { isAside } from "./marks.ts";
import useShield, { type Shield, type Spoilable } from "@/utils/hooks/useShield.ts";
import { ownedOf } from "./owned.ts";
import { useReducedMotion } from "motion/react";

import type { ProgressChange } from "@/components/pages/Library/utils/several.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { LibraryFile, SeriesDetail, Unit, UnitKind, UnitState } from "@/api/Library/index.ts";

/** Everything the parts of the Series page share. */
/** Subtitles that were picked: for the video of an episode, or without a `unit` for the season, each with its own. */
export type Subtitling = { unit: Unit | null; file: LibraryFile | null; picks: ReadonlyArray<SubtitlePick> };

/** The file that *File details* is open for. Extras have no unit. */
export type Inspected = { file: LibraryFile; unit: Unit | null };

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
	/** The first that is out and not watched, or a special whose place is here. */
	next: Unit | null;
	/** Another series goes in this place, and is next (D-93). */
	between: LibraryItem | null;
	/** Out, not watched, not here, not on its way, and not passed over. */
	missing: ReadonlyArray<Unit>;
	/** Filler and recaps that are not here. In `missing` too, unless they are passed over (F27). */
	aside: ReadonlyArray<Unit>;
	/** The missing ones between the first and the last that is here or done (D-93). */
	gaps: ReadonlyArray<Unit>;
	/** The one the release picker is about. */
	selected: Unit | null;
	/** `show` scrolls the picker into view when it is not. */
	select: (unit: Unit, show?: boolean) => void;
	quality: ReleaseQuality;
	setQuality: (quality: ReleaseQuality) => void;
	/** The sources that can be asked for releases, in the user's order. */
	sources: ReadonlyArray<Source>;
	/** The ids of the ones that are asked. Empty is all of them. Kept on this device, one choice for anime and one for manga. */
	onlySources: ReadonlyArray<string>;
	setOnlySources: (ids: ReadonlyArray<string>) => void;
	/** Everything the sources list of the series: its packs come from here. */
	seriesReleases: ReadonlyArray<Release>;
	/** For the selected one, in the quality that is picked. */
	releases: ReadonlyArray<Release>;
	/** Before the quality filter. */
	allReleases: ReadonlyArray<Release>;
	/** The ones of the picker that are here, by release key. */
	mine: ReadonlyMap<string, LibraryFile>;
	releasesState: "off" | "asking" | "failed" | "ready";
	askAgain: () => void;
	get: SearchGet;
	/** Picks a unit and puts its releases side by side (F164). */
	compare: (unit: Unit) => void;
	/** Finds the best release of a unit and gets it. */
	getUnit: (unit: Unit) => Promise<void>;
	/** The unit `getUnit` is asking the sources about. */
	finding: number | null;
	setWatched: (unit: Unit, watched: boolean) => void;
	/** Several at once, with one undo. Only the ones it changes, and none that is not out yet. */
	setSeveral: (picked: ReadonlyArray<Unit>, watched: boolean) => void;
	/** How many there are in all, as far as anyone knows. */
	total: number | null;
	/** *Edit progress*: also for a series that is not in the library yet. */
	saveProgress: (next: ProgressChange) => void;
	/** Another count. The next ones are marked, or the last ones are not any more. */
	setDone: (done: number) => void;
	markUpto: (unit: Unit) => void;
	/** *Comes after…* is open for this special, or for the whole series in another one. */
	placing: Unit | "series" | null;
	place: (what: Unit | "series" | null) => void;
	/** *Add a subtitle…* has files, and asks for their languages. */
	subtitling: Subtitling | null;
	/** Asks for the files first. */
	addSubtitles: (unit: Unit, file: LibraryFile) => void;
	/** Asks for the subtitles of several episodes. `null` while there is no video to put them beside. */
	addSeason: (() => void) | null;
	closeSubtitles: () => void;
	inspecting: Inspected | null;
	inspect: (what: Inspected | null) => void;
	shield: Shield;
	/** A unit as the spoiler shield knows it. */
	asSpoiler: (unit: Unit) => Spoilable;
	/** Its title, or `null` when there is none or it is not to be seen yet (F46). */
	titleOf: (unit: Unit) => string | null;
};

const LEAST_ASKING_MS = 900;

const byNumber = (a: Unit, b: Unit): number => a.number - b.number;

/** What the page shows while *Mark up to here*, or a new count from *Edit*, can still be undone. */
function asWatched(unit: Unit): Unit {
	return unit.state === "watched" ? unit : { ...unit, state: "watched", skipped: false };
}

/** What a unit is again once it is not watched any more. */
function backTo({ file, airedAt }: Unit): UnitState {
	if (file && !file.missing) return "on_disk";
	return airedAt !== null && airedAt > Date.now() ? "upcoming" : "missing";
}

/**
 * The state of the Series page: the units, which one is picked, its releases, and what can be done with them. `reveal` brings the picker in
 * sight when it is folded away.
 *
 * The picked unit lives in the address (`?u=28`, and `&kind=volume` when it is not what the series is counted in), so other screens can link
 * to it.
 *
 * @example
 * ```ts
 * const page = useSeriesPage(detail);
 * ```
 */
export default function useSeriesPage(detail: SeriesDetail, reveal?: () => void): SeriesPageModel {
	const { mode, counted, series, inLibrary } = detail;
	const seriesId = series.seriesId ?? 0;

	// Refs
	const transfersRef = useRef<string | null>(null);

	// State
	const [quality, setQuality] = useState<ReleaseQuality>("all");
	const [kept, setKept] = useState<ReadonlyArray<string>>(() => readIds(`enten.series.sources.${mode}`));
	const [finding, setFinding] = useState<number | null>(null);
	const [asking, setAsking] = useState<boolean>(false);
	const [placing, place] = useState<Unit | "series" | null>(null);
	const [subtitling, setSubtitling] = useState<Subtitling | null>(null);
	const [inspecting, inspect] = useState<Inspected | null>(null);

	// Hooks
	const { t } = useIntl();
	const reduced = Boolean(useReducedMotion());
	const client = useQueryClient();
	const hidden = useHiddenKeys();
	const [params, patchParams] = useUrlParams();
	const get = useSearchGet(mode, seriesId);
	const { edits, binning, closeBin, bin } = useLibraryEdits(mode);
	const shield = useShield(mode);
	const { data: installed } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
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
	const waits = waitingDone(hidden).get(seriesId);
	// More than the page has rows for: a manga whose length nobody knows.
	const done = waits ?? units.filter((unit) => unit.state === "watched").length;
	const total = (counted === "volume" ? series.volumes : (series.episodes ?? series.chapters)) ?? (mode === "anime" && units.length > 0 ? units.length : null);
	const item = hidden.has(`series-${seriesId}`) || inLibrary === null ? null : withDone(inLibrary, waits);
	// What Play opens on a card too: the one that was begun goes before an earlier one that was left out.
	const opens = item && waits === undefined && item.next && !item.next.of ? item.next.unitId : null;
	const next =
		[...specials, ...units].find((unit) => unit.id === opens && unit.state !== "watched") ??
		units.find((unit) => unit.state !== "watched" && unit.state !== "upcoming" && !unit.skipped) ??
		null;
	const hasVideos = mode === "anime" && [...units, ...specials].some(({ file }) => file && !file.missing);
	const takesDrops = hasVideos && subtitling === null;
	const between = item && waits === undefined && item.next?.of ? item : null;
	const missing = units.filter((unit) => unit.state === "missing" && !unit.skipped);
	const aside = units.filter((unit) => unit.state === "missing" && isAside(unit));
	const gaps = missing.filter((unit) => inLibrary?.gaps.includes(unit.number));
	const kind = params.get("kind") ?? counted;
	const number = params.get("u");
	const picked = number === null ? undefined : [...units, ...volumes, ...specials].find((unit) => unit.kind === kind && unit.number === Number(number));
	const selected = picked ?? next ?? units.filter((unit) => unit.state !== "upcoming").pop() ?? units[0] ?? null;
	const sources = (installed ?? []).filter(isAsked);
	// One that was removed or switched off is not waited for. When none of them is left, all are asked again.
	const only = kept.filter((id) => sources.some((source) => source.id === id));
	const asks = isTauriRuntime() && sources.length > 0;
	const forUnit = useQuery({
		...unitReleasesOptions(client, detail, selected ?? { kind: counted, number: 0, volume: null }, only),
		enabled: asks && selected !== null,
	});
	// A manga that still comes out has no known chapters: then the picker shows all there is.
	const forSeries = useQuery({ ...seriesReleasesOptions(detail, only), enabled: asks });
	const found = selected === null ? forSeries : forUnit;
	const allReleases = found.data ?? [];
	const mine = ownedOf(allReleases, [...(selected?.file ? [selected.file] : []), ...detail.extras]);

	// Memoized Functions
	const takeDrop = useEffectEvent((paths: ReadonlyArray<string>): void => void matchSeason(paths));

	// Effects
	useEffect(() => {
		if (transfersRef.current !== null && transfersRef.current !== transfers)
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode, "series", seriesId] });
		transfersRef.current = transfers;
	}, [transfers, client, mode, seriesId]);

	useEffect(() => (takesDrops ? takeSubtitles((paths) => takeDrop(paths)) : undefined), [takesDrops]);

	// Functions
	function asSpoiler({ id, kind: of, number: n, state, progress }: Unit): Spoilable {
		return { seriesId, kind: of, number: n, seen: state === "watched" || (progress !== null && progress.fraction > 0), next: next?.id === id };
	}

	function select(unit: Unit, show = false): void {
		patchParams({ u: String(unit.number), kind: unit.kind === counted ? null : unit.kind });
		if (!show) return;
		reveal?.();
		const picker = document.getElementById("series-releases");
		const box = picker?.getBoundingClientRect();
		if (picker && box && (box.top < 0 || box.top > window.innerHeight * 0.7)) picker.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
	}

	function compare(unit: Unit): void {
		patchParams({ u: String(unit.number), kind: unit.kind === counted ? null : unit.kind, compare: "1" });
	}

	function setOnlySources(ids: ReadonlyArray<string>): void {
		setKept(ids);
		writeIds(`enten.series.sources.${mode}`, ids);
		// What is still being asked is not wanted any more, and the new questions would wait behind it at the same sites.
		void client.cancelQueries({ queryKey: [RELEASES_KEY, mode, seriesId] });
	}

	async function askAgain(): Promise<void> {
		if (asking) return;
		setAsking(true);
		// Shorter than this it would be a flash, and nobody would know that it asked.
		const least = new Promise((resolve) => {
			window.setTimeout(resolve, LEAST_ASKING_MS);
		});
		await forSeries.refetch();
		if (selected !== null) await forUnit.refetch();
		await least;
		setAsking(false);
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
			const list = await client.fetchQuery(unitReleasesOptions(client, detail, unit, only));
			const best = list.find((release) => hasQuality(release, quality)) ?? list[0];
			if (best) await get.start(best.hit, best.key, best.of);
			else showToast({ key: "series-get", text: t("series.get.none", { unit: unitLabel(unit, t) }) });
		} catch (cause) {
			// Other sources were picked meanwhile.
			if (isCancelledError(cause)) return;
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

	async function saveWatched(marked: ReadonlyArray<Unit>, watched: boolean): Promise<void> {
		const ids = new Set(marked.map(({ id }) => id));
		const now = (unit: Unit): Unit => (ids.has(unit.id) ? { ...unit, state: watched ? "watched" : backTo(unit) } : unit);
		client.setQueryData(queryKey, (prev) => prev && { ...prev, units: prev.units.map(now) });
		try {
			for (const { id } of marked) await progressSet(id, watched ? { fraction: 1, completed: true } : { fraction: 0, completed: false });
		} catch (cause) {
			failed(cause);
		}
		await reload();
	}

	async function putBack(marked: ReadonlyArray<Unit>): Promise<void> {
		try {
			for (const { id, progress } of marked) await progressSet(id, { fraction: progress?.fraction ?? 0, completed: progress?.completed ?? false });
		} catch (cause) {
			failed(cause);
		}
		await reload();
	}

	function setWatched(unit: Unit, watched: boolean): void {
		void saveWatched([unit], watched);
		showToast({
			key: `unit-${unit.id}`,
			text: t(watched ? "series.mark.did" : "series.mark.undid", { mode, unit: unitLabel(unit, t) }),
			undo: () => void putBack([unit]),
		});
	}

	function setSeveral(picked: ReadonlyArray<Unit>, watched: boolean): void {
		// From the first to the last, so the history has them in the order they are watched in.
		const marked = picked.filter(({ state }) => (watched ? state !== "watched" && state !== "upcoming" : state === "watched")).sort(byNumber);
		if (marked.length === 0) return;
		void saveWatched(marked, watched);
		showToast({
			key: `several-${seriesId}`,
			text: t(watched ? "series.several.did" : "series.several.undid", { mode, count: marked.length }),
			undo: () => void putBack(marked),
		});
	}

	async function addWithProgress({ done: count, ...next }: ProgressChange): Promise<void> {
		try {
			if (count !== done) await unitsSetDone(seriesId, count);
			await librarySet(seriesId, next);
			showToast({ key: `done-${seriesId}`, tone: "done", text: t("series.progress.saved", { name: series.title }) });
		} catch (cause) {
			failed(cause);
		}
		await reload();
	}

	function saveProgress(next: ProgressChange): void {
		if (item) edits.setProgress(item, next);
		else void addWithProgress(next);
	}

	function setDone(count: number): void {
		const left = units.filter((unit) => unit.state !== "watched");
		const more = count - done;
		// With one left out on the way, "the first 6" would take back the 9th. The next ones are marked instead.
		const gap = units.findIndex((unit) => unit.state !== "watched");
		const gaps = gap >= 0 && units.slice(gap).some((unit) => unit.state === "watched");
		if (more <= 0 || !gaps || left.length < more) {
			edits.setDone({ seriesId, title: series.title }, count);
			return;
		}
		const marked = left.slice(0, more);
		void saveWatched(marked, true);
		showToast({ key: `done-${seriesId}`, text: t("library.edit.done", { mode, name: series.title, count }), undo: () => void putBack(marked) });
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

	async function matchSeason(paths: ReadonlyArray<string>): Promise<void> {
		if (paths.length > 0) setSubtitling({ unit: null, file: null, picks: await matchSubtitles(paths, [...units, ...specials]) });
	}

	async function addSeason(): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			await matchSeason(await pickSubtitles(t("series.subtitle.pick"), t("series.subtitle.kind")));
		} catch (cause) {
			showToast({ key: "subtitle-pick", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	async function addSubtitles(unit: Unit, file: LibraryFile): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			const paths = await pickSubtitles(t("series.subtitle.pick"), t("series.subtitle.kind"));
			if (paths.length === 0) return;
			inspect(null);
			setSubtitling({ unit, file, picks: wholePairs(paths).map((path) => ({ path, lang: languageOf(path), unitId: unit.id })) });
		} catch (cause) {
			showToast({ key: "subtitle-pick", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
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
		between,
		missing,
		aside,
		gaps,
		selected,
		select,
		quality,
		setQuality,
		sources,
		onlySources: only,
		setOnlySources,
		askAgain: () => void askAgain(),
		allReleases,
		mine,
		seriesReleases: forSeries.data ?? [],
		releases: allReleases.filter((release) => hasQuality(release, quality)),
		releasesState: !asks ? "off" : asking ? "asking" : found.isError ? "failed" : found.isPending ? "asking" : "ready",
		get,
		compare,
		getUnit,
		finding,
		setWatched,
		setSeveral,
		markUpto,
		done,
		total,
		setDone,
		saveProgress,
		placing,
		place,
		subtitling,
		addSubtitles: (unit, file) => void addSubtitles(unit, file),
		addSeason: hasVideos ? (): void => void addSeason() : null,
		closeSubtitles: () => setSubtitling(null),
		inspecting,
		inspect,
		shield,
		asSpoiler,
		titleOf: (unit) => shield.titleOf({ ...asSpoiler(unit), title: unit.title }),
	};
}
