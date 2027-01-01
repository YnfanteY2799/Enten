import { isPack, shortName, unitReleasesOptions, type Release } from "@/components/pages/Series/utils/releases.ts";
import { addInspectedTorrent, type PendingTorrent } from "@/utils/functions/addTorrent.ts";
import { effective, groupKey } from "@/components/pages/Following/utils/prefs.ts";
import { releasePrefsOptions, RULES_KEY, type CalendarItem, type ReleasePrefs } from "@/api/Rules/index.ts";
import { LIBRARY_KEY, seriesDetailOptions } from "@/api/Library/index.ts";
import { dismissToast, showToast } from "@/stores/undoStore.ts";
import { releasesPath } from "@/components/pages/Following/utils/agenda.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import addRelease from "@/components/pages/Series/utils/addRelease.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { useEffect, useRef, useState } from "react";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useQueryClient } from "@tanstack/react-query";
import { isAsked } from "@/components/pages/Sources/utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { readIds } from "@/utils/functions/flags.ts";
import { itemKey } from "./shown.ts";
import { useNavigate } from "react-router";

import type { Mode } from "@/types/common.ts";

type Question = { item: CalendarItem; torrent: PendingTorrent; what: string };

export type GetNow = {
	/** The `itemKey` of those that are being fetched. */
	busy: ReadonlySet<string>;
	start: (item: CalendarItem) => void;
	/** What Safety wants the user to look at first. */
	pending: PendingTorrent | null;
	answering: boolean;
	error: string | null;
	confirm: () => void;
	cancel: () => void;
};

/**
 * The release that the preferences like best: the resolution first, then the order of the groups, then the order of the sources.
 *
 * ponytail: the other wishes of a rule (codec, audio, words) are not asked here. *See the releases* and the rule itself know them.
 */
function bestOf(releases: ReadonlyArray<Release>, { resolution, groups }: ReleasePrefs): Release | null {
	const order = groups.map(({ name }) => groupKey(name));
	const wanted = resolution?.replace(/p$/, "");
	const rank = ({ parsed }: Release): number => {
		const place = parsed.group ? order.indexOf(groupKey(parsed.group)) : -1;
		const isWanted = !wanted || parsed.resolution?.replace(/p$/, "") === wanted;
		return (isWanted ? 0 : order.length + 1) + (place < 0 ? order.length : place);
	};
	const usable = releases.filter((one) => !isPack(one) && one.hit.seeders !== 0);
	return usable.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/**
 * Downloads an episode or chapter from its card: looks for it at the sources, takes the best release, and runs Safety before it is added.
 *
 * Trap: it goes on when the page is left. A question of Safety has no dialog then, so a notice leads to the releases.
 *
 * @example
 * ```tsx
 * const get = useGetNow("anime");
 * <button type="button" onClick={(): void => get.start(item)} />
 * ```
 */
export default function useGetNow(mode: Mode): GetNow {
	// Refs
	const isHereRef = useRef<boolean>(true);

	// State
	const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
	const [questions, setQuestions] = useState<ReadonlyArray<Question>>([]);
	const [answering, setAnswering] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const navigate = useNavigate();
	const { getFrom } = useSettingsSlice("downloads").value;

	// Constants
	const question = questions[0] ?? null;

	// Effects
	useEffect(() => {
		isHereRef.current = true;
		return () => {
			isHereRef.current = false;
		};
	}, []);

	// Functions
	const toastKey = (item: CalendarItem): string => `get-${itemKey(item)}`;

	/** "Episode 19 of Frieren". */
	const nameOf = ({ series, next }: CalendarItem): { unit: string; name: string } => ({
		name: series.title,
		unit: unitLabel({ kind: next.kind, number: next.number ?? 0 }, t),
	});

	/** With the way to all of its releases, to choose one by hand. */
	function say(item: CalendarItem, text: string, tone: "info" | "error"): void {
		const path = releasesPath(item.series, item.next.number);
		showToast({ key: toastKey(item), tone, text, wrap: true, action: { label: t("calendar.get.releases"), run: () => void navigate(path) } });
	}

	async function added(item: CalendarItem, what: string): Promise<void> {
		showToast({ key: toastKey(item), tone: "done", text: t("calendar.get.queued", { ...nameOf(item), what }) });
		await Promise.all(
			[
				[RULES_KEY, mode],
				[LIBRARY_KEY, mode],
			].map((queryKey) => client.invalidateQueries({ queryKey })),
		);
	}

	async function look(item: CalendarItem, seriesId: number, number: number): Promise<void> {
		const { kind } = item.next;
		const [detail, sources, own, base] = await Promise.all([
			client.fetchQuery(seriesDetailOptions(mode, seriesId)),
			client.fetchQuery(sourcesListOptions(mode)),
			client.fetchQuery(releasePrefsOptions(mode, seriesId)),
			client.fetchQuery(releasePrefsOptions(mode, null)),
		]);
		// As on the page of the series: only the sources that were picked there, unless none of them is left.
		const only = readIds(`enten.series.sources.${mode}`).filter((id) => sources.some((source) => source.id === id && isAsked(source)));
		const volume = detail.units.find((unit) => unit.kind === kind && unit.number === number)?.volume ?? null;
		const releases = await client.fetchQuery(unitReleasesOptions(client, detail, { kind, number, volume }, only));
		const best = bestOf(releases, effective(own, base));
		if (!best) {
			say(item, t("calendar.get.none", nameOf(item)), "info");
			return;
		}
		const what = shortName(best.parsed, best.hit.title);
		const torrent = await addRelease(best.hit, { mode, seriesId: best.of ?? seriesId, getFrom });
		if (!torrent) {
			await added(item, what);
		} else if (isHereRef.current) {
			dismissToast(toastKey(item));
			setQuestions((prev) => [...prev, { item, torrent, what }]);
		} else {
			say(item, t("calendar.get.look", nameOf(item)), "info");
		}
	}

	async function start(item: CalendarItem): Promise<void> {
		const key = itemKey(item);
		const { series, next } = item;
		if (busy.has(key) || series.seriesId === null || next.number === null) return;
		setBusy((prev) => new Set(prev).add(key));
		showToast({ key: toastKey(item), tone: "busy", seconds: null, text: t("calendar.get.looking", nameOf(item)) });
		try {
			await look(item, series.seriesId, next.number);
		} catch (cause) {
			say(item, t("rules.failed", { name: series.title, error: ipcMessage(cause, t("search.get.error")) }), "error");
		}
		setBusy((prev) => new Set([...prev].filter((one) => one !== key)));
	}

	function cancel(): void {
		setError(null);
		setQuestions((prev) => prev.slice(1));
	}

	async function confirm(): Promise<void> {
		if (!question || question.torrent.report.blocked) return;
		setAnswering(true);
		setError(null);
		try {
			await addInspectedTorrent(question.torrent);
			cancel();
			await added(question.item, question.what);
		} catch (cause) {
			setError(ipcMessage(cause, t("search.get.error")));
		}
		setAnswering(false);
	}

	return { busy, error, answering, cancel, pending: question?.torrent ?? null, start: (item) => void start(item), confirm: () => void confirm() };
}
