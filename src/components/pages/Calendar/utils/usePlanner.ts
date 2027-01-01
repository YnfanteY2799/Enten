import { RULES_KEY, rulesListOptions, rulesSave, seasonPickSet, seasonPicksOptions, type SeasonChoice } from "@/api/Rules/index.ts";
import { LIBRARY_KEY, libraryListOptions, librarySet, seriesOpen } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { seriesSeasonOptions, type SeasonSeries } from "@/api/Search/index.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { SeasonName } from "./planner.ts";

export type Planner = {
	/** What starts in the season. `undefined` until it is known. */
	series: ReadonlyArray<SeasonSeries> | undefined;
	isError: boolean;
	isFetching: boolean;
	retry: () => void;
	/** What was picked is known. Until then nothing is no answer. */
	isRead: boolean;
	/** By `seriesKey`. */
	picks: ReadonlyMap<string, SeasonChoice>;
	counts: Record<SeasonChoice, number>;
	/** What was kept and is not followed yet, in the order it was kept. */
	waiting: ReadonlyArray<SeasonSeries>;
	/** The same again takes it back. */
	pick: (series: SeasonSeries, choice: SeasonChoice) => void;
	sending: boolean;
	/** Puts what waits in Plan to Watch, and follows it. */
	send: () => void;
};

/**
 * The planner of a season (F74): what starts in it, what the user said of each, and sending what they keep to the plan.
 *
 * Trap: a rule made before the first episode takes what comes out from then on, so nothing has to wait for the day it starts.
 *
 * @example
 * ```ts
 * const { series, picks, pick, send } = usePlanner({ season: "winter", year: 2027 });
 * ```
 */
export default function usePlanner({ season, year }: SeasonName): Planner {
	// State
	const [sending, setSending] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const enabled = isTauriRuntime();
	const options = seasonPicksOptions(season, year);
	const chart = useQuery({ ...seriesSeasonOptions("anime", season, year), enabled });
	const { data: said, isPending } = useQuery({ ...options, enabled });
	const { data: rules } = useQuery({ ...rulesListOptions("anime"), enabled });
	const { data: library } = useQuery({ ...libraryListOptions("anime"), enabled });

	// Constants
	const picks = new Map((said ?? []).map(({ seriesRef, pick: choice }) => [seriesKey({ seriesRef, seriesId: null }), choice]));
	const count = (wanted: SeasonChoice): number => [...picks.values()].filter((one) => one === wanted).length;
	const followed = new Set((rules ?? []).map(({ series }) => seriesKey(series)));
	const byKey = new Map((chart.data ?? []).map((one) => [seriesKey(one), one]));
	// Until the rules are known nothing waits: sending one that is followed would write over its rule.
	const waiting = [...(rules ? picks : [])].flatMap(([key, choice]) => {
		const series = byKey.get(key);
		return choice === "keep" && series && !followed.has(key) ? [series] : [];
	});

	// Functions
	function failed(name: string, cause: unknown): void {
		showToast({ key: "series-edit", tone: "error", text: t("library.edit.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
	}

	async function pick(series: SeasonSeries, choice: SeasonChoice): Promise<void> {
		const key = seriesKey(series);
		const seriesRef = refOf(series);
		const next = picks.get(key) === choice ? null : choice;
		// An answer that is on its way still has the old one.
		await client.cancelQueries({ queryKey: options.queryKey });
		client.setQueryData(options.queryKey, (prev) => {
			const others = (prev ?? []).filter((one) => seriesKey({ ...one, seriesId: null }) !== key);
			return next === null ? others : [...others, { seriesRef, pick: next }];
		});
		try {
			await seasonPickSet(season, year, seriesRef, next);
		} catch (cause) {
			failed(series.title, cause);
			await client.invalidateQueries({ queryKey: options.queryKey });
		}
	}

	/** One after the other: the plan has them in this order, and the tracker is asked about one at a time. */
	async function send(): Promise<void> {
		if (sending || !library) return;
		const shelf = new Set(library.map(seriesKey));
		let sent = 0;
		setSending(true);
		for (const series of waiting) {
			try {
				const id = series.seriesId ?? (await seriesOpen("anime", refOf(series))).id;
				if (!shelf.has(seriesKey(series))) await librarySet(id, { status: "planning" });
				await rulesSave({ seriesId: id, enabled: true, names: [], sourceIds: [], backupSourceIds: [], startFrom: null, prefs: null });
				sent += 1;
			} catch (cause) {
				failed(series.title, cause);
				// Without an answer for one there is none for the others.
				break;
			}
		}
		if (sent > 0) showToast({ key: "planner-sent", text: t("planner.sent", { count: sent }) });
		await Promise.all([[LIBRARY_KEY, "anime"], [RULES_KEY, "anime"], ["series-season"]].map((queryKey) => client.invalidateQueries({ queryKey })));
		setSending(false);
	}

	return {
		series: chart.data,
		isError: chart.isError,
		isFetching: chart.isFetching,
		retry: () => void chart.refetch(),
		isRead: !isPending,
		picks,
		counts: { keep: count("keep"), maybe: count("maybe"), skip: count("skip") },
		waiting,
		pick: (series, choice) => void pick(series, choice),
		sending,
		send: () => void send(),
	};
}
