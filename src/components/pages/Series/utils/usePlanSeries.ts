import { LIBRARY_KEY, libraryRemove, librarySet, seriesDetailOptions, seriesOpen, type ListStatus, type TryNext } from "@/api/Library/index.ts";
import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type Named = Pick<TryNext, "series">;

/** What they are named beside: the series of a page, or the one that was searched. */
type Beside = { mode: Mode; series: Pick<SeriesCard, "seriesId" | "seriesRef" | "title"> };

type PlanSeries = {
	plan: (next: Named) => Promise<void>;
	planAll: (all: ReadonlyArray<Named>) => Promise<void>;
	busy: string | null;
};

/**
 * Puts series the page names in *Up next*, with an Undo that takes them out again. `busy`: the `seriesKey` of the one on its way.
 *
 * `planAll` puts several there in the order they are given.
 *
 * @example
 * ```tsx
 * const { plan, busy } = usePlanSeries(page.detail);
 * <button type="button" onClick={(): void => void plan(next)} aria-busy={busy === seriesKey(next.series)} />
 * ```
 */
export default function usePlanSeries({ mode, series: from }: Beside): PlanSeries {
	// State
	const [busy, setBusy] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Constants
	const { queryKey } = seriesDetailOptions(mode, from.seriesId ?? 0);

	// Functions
	function show(key: string, status: ListStatus | null): void {
		client.setQueryData(
			queryKey,
			(prev) => prev && { ...prev, recommended: prev.recommended.map((one) => (seriesKey(one.series) === key ? { ...one, status } : one)) },
		);
	}

	async function run(name: string, work: () => Promise<void>): Promise<void> {
		try {
			await work();
		} catch (cause) {
			showToast({ key: "series-edit", tone: "error", text: t("library.edit.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
		}
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	async function plan({ series }: Named): Promise<void> {
		if (busy !== null) return;
		const { title } = series;
		const key = seriesKey(series);
		setBusy(key);
		await run(title, async () => {
			const id = series.seriesId ?? (await seriesOpen(mode, refOf(series))).id;
			await librarySet(id, { status: "planning" });
			show(key, "planning");
			showToast({
				key: `status-${String(id)}`,
				text: t("library.edit.moved", { name: title, status: t("library.status.planning", { mode }) }),
				undo: () =>
					void run(title, async () => {
						show(key, null);
						await libraryRemove(id, false);
					}),
			});
		});
		setBusy(null);
	}

	async function planAll(all: ReadonlyArray<Named>): Promise<void> {
		if (busy !== null) return;
		const added: Array<number> = [];
		// One after the other: each goes to the end of the plan.
		for (const { series } of all) {
			setBusy(seriesKey(series));
			try {
				const id = series.seriesId ?? (await seriesOpen(mode, refOf(series))).id;
				await librarySet(id, { status: "planning" });
				added.push(id);
			} catch (cause) {
				showToast({ key: "series-edit", tone: "error", text: t("library.edit.failed", { name: series.title, error: ipcMessage(cause, t("undo.failed")) }) });
				break;
			}
		}
		if (added.length > 0)
			showToast({
				key: `story-${seriesKey(from)}`,
				text: t("series.story.planned", { count: added.length, mode }),
				undo: () =>
					void run(from.title, async () => {
						// Settled, not all: one failure must not hold back the rest, and the page is read again after the last one.
						const results = await Promise.allSettled(added.map((id) => libraryRemove(id, false)));
						const failed = results.find((result) => result.status === "rejected");
						if (failed) throw failed.reason;
					}),
			});
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		setBusy(null);
	}

	return { plan, planAll, busy };
}
