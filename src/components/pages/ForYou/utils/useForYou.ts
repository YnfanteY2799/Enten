import { LIBRARY_KEY, libraryRemove, librarySet, seriesOpen, type ListStatus } from "@/api/Library/index.ts";
import { forYouOptions, recoDismissClear, recoDismissSet, type ForYou, type Pick } from "@/api/ForYou/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

export type ForYouPage = {
	/** `undefined` until it is known. */
	page: ForYou | undefined;
	error: string | null;
	busy: boolean;
	retry: () => void;
	/** The `seriesKey` of the one on its way into the plan. */
	planning: string | null;
	plan: (pick: Pick) => void;
	dismiss: (pick: Pick) => void;
	/** All of the mode count again. */
	restore: () => void;
	/** After a setting it goes by was saved. */
	refresh: () => Promise<void>;
};

/** Every shelf through `change`. One that has nothing left is gone. Tonight's pick waits for the next one, so the hero is never empty. */
function withPicks(page: ForYou, change: (picks: Array<Pick>) => Array<Pick>): ForYou {
	const shelves = <T extends { picks: Array<Pick> }>(all: Array<T>): Array<T> =>
		all.map((one) => ({ ...one, picks: change(one.picks) })).filter(({ picks }) => picks.length > 0);
	return {
		...page,
		because: shelves(page.because),
		moods: shelves(page.moods),
		makers: page.makers.flatMap((maker) => change([maker.next]).map((next) => ({ ...maker, next }))),
		again: change(page.again),
		plan: change(page.plan),
	};
}

/**
 * What For you shows, and the two things every card does: *Plan* and *Not interested*, each with its Undo.
 *
 * @example
 * ```ts
 * const { page, plan, dismiss } = useForYou("anime");
 * ```
 */
export default function useForYou(mode: Mode): ForYouPage {
	// State
	const [planning, setPlanning] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const options = forYouOptions(mode);
	const query = useQuery({ ...options, enabled: isTauriRuntime() });

	// Functions
	function show(change: (page: ForYou) => ForYou): void {
		client.setQueryData(options.queryKey, (prev) => prev && change(prev));
	}

	function showStatus(key: string, status: ListStatus | null): void {
		const named = (one: Pick): Pick => (seriesKey(one.series) === key ? { ...one, status } : one);
		show((page) => ({ ...withPicks(page, (picks) => picks.map(named)), tonight: page.tonight && named(page.tonight) }));
	}

	/** What failed is said, and the page shows what is true again. */
	async function run(name: string, work: () => Promise<void>, stale: ReadonlyArray<string> = options.queryKey): Promise<void> {
		try {
			await work();
		} catch (cause) {
			showToast({ key: "series-edit", tone: "error", text: t("library.edit.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
		}
		await client.invalidateQueries({ queryKey: stale });
	}

	async function plan({ series, status }: Pick): Promise<void> {
		if (planning !== null) return;
		const { title } = series;
		const key = seriesKey(series);
		const shelf = [LIBRARY_KEY, mode];
		setPlanning(key);
		await run(
			title,
			async () => {
				const id = series.seriesId ?? (await seriesOpen(mode, refOf(series))).id;
				await librarySet(id, { status: "planning" });
				showStatus(key, "planning");
				showToast({
					key: `status-${String(id)}`,
					text: t("library.edit.moved", { name: title, status: t("library.status.planning", { mode }) }),
					undo: () =>
						void run(
							title,
							async () => {
								showStatus(key, status);
								// One that was on the shelf goes back to its place there.
								if (status === null) await libraryRemove(id, false);
								else await librarySet(id, { status });
							},
							shelf,
						),
				});
			},
			shelf,
		);
		setPlanning(null);
	}

	async function dismiss({ series }: Pick): Promise<void> {
		const { title } = series;
		const key = seriesKey(series);
		// An answer that is on its way still has it.
		await client.cancelQueries({ queryKey: options.queryKey });
		show((page) => withPicks(page, (picks) => picks.filter((one) => seriesKey(one.series) !== key)));
		await run(title, async () => {
			await recoDismissSet(mode, series, true);
			showToast({
				key: `reco-${key}`,
				text: t("foryou.dismissed", { name: title }),
				undo: () => void run(title, async () => void (await recoDismissSet(mode, series, false))),
			});
		});
	}

	return {
		page: query.data,
		error: query.error && ipcMessage(query.error, t("undo.failed")),
		busy: query.isFetching,
		retry: () => void query.refetch(),
		planning,
		plan: (pick) => void plan(pick),
		dismiss: (pick) => void dismiss(pick),
		restore: () => void run(t("nav.foryou"), async () => void (await recoDismissClear(mode))),
		refresh: () => client.invalidateQueries({ queryKey: options.queryKey }),
	};
}
