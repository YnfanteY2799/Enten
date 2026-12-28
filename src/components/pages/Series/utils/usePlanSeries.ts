import { LIBRARY_KEY, libraryRemove, librarySet, seriesDetailOptions, seriesOpen, type ListStatus, type TryNext } from "@/api/Library/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { SeriesPageModel } from "./useSeriesPage.ts";

/**
 * Puts a series the page recommends in *Up next*, with an Undo that takes it out again. `busy`: the AniList id of the one on its way.
 *
 * @example
 * ```tsx
 * const { plan, busy } = usePlanSeries(page.detail);
 * <button type="button" onClick={(): void => void plan(next)} aria-busy={busy === next.series.anilistId} />
 * ```
 */
export default function usePlanSeries({ mode, series: from }: SeriesPageModel["detail"]): { plan: (next: TryNext) => Promise<void>; busy: number | null } {
	// State
	const [busy, setBusy] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();

	// Constants
	const { queryKey } = seriesDetailOptions(mode, from.seriesId ?? 0);

	// Functions
	function show(anilistId: number, status: ListStatus | null): void {
		client.setQueryData(
			queryKey,
			(prev) => prev && { ...prev, recommended: prev.recommended.map((one) => (one.series.anilistId === anilistId ? { ...one, status } : one)) },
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

	async function plan({ series }: TryNext): Promise<void> {
		if (busy !== null) return;
		const { anilistId, title } = series;
		setBusy(anilistId);
		await run(title, async () => {
			const id = series.seriesId ?? (await seriesOpen(mode, anilistId)).id;
			await librarySet(id, { status: "planning" });
			show(anilistId, "planning");
			showToast({
				key: `status-${String(id)}`,
				text: t("library.edit.moved", { name: title, status: t("library.status.planning", { mode }) }),
				undo: () =>
					void run(title, async () => {
						show(anilistId, null);
						await libraryRemove(id, false);
					}),
			});
		});
		setBusy(null);
	}

	return { plan, busy };
}
