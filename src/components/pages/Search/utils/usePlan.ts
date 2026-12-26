import { LIBRARY_KEY, libraryListOptions, planReorder, planStar, type LibraryItem } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sortPlan, type PlanSort } from "./plan.ts";
import { useMemo } from "react";

import type { Mode } from "@/types/common.ts";

export type Plan = {
	/** `null` until the library has answered. */
	items: ReadonlyArray<LibraryItem> | null;
	failed: boolean;
	/** It is asking again. */
	busy: boolean;
	refresh: () => void;
	star: (item: LibraryItem, on: boolean) => void;
	/** Every planned series, in the new order. */
	reorder: (seriesIds: ReadonlyArray<number>) => void;
};

/**
 * Plan to Watch / Read as the library has it, with the star and the user's own order. Both show at once and go back when Enten could not
 * save them. Series on their way out (*Undo* still shows) are left out.
 *
 * @example
 * ```ts
 * const plan = usePlan(mode, "mine");
 * plan.star(item, true);
 * ```
 */
export default function usePlan(mode: Mode, sort: PlanSort): Plan {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const hidden = useHiddenKeys();
	const options = libraryListOptions(mode);
	const { data, isError, isFetching, refetch } = useQuery({ ...options, enabled: isTauriRuntime() });

	// Memoized Constants
	const items = useMemo(() => {
		if (data) return sortPlan(data, sort).filter((item) => !hidden.has(`series-${item.seriesId}`));
		return isTauriRuntime() && !isError ? null : [];
	}, [data, sort, hidden, isError]);

	// Functions
	async function save(change: (item: LibraryItem) => LibraryItem, work: () => Promise<unknown>): Promise<void> {
		// An answer still on its way is from before this change.
		await client.cancelQueries({ queryKey: options.queryKey });
		client.setQueryData(options.queryKey, (prev) => prev?.map(change));
		try {
			await work();
		} catch (cause) {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			showToast({ key: "plan", tone: "error", text: t("search.plan.failed", { error: ipcMessage(cause, t("undo.failed")) }) });
		}
	}

	function star({ seriesId, plan }: LibraryItem, on: boolean): void {
		const next = { position: plan?.position ?? Number.MAX_SAFE_INTEGER, starred: on };
		void save(
			(item) => (item.seriesId === seriesId ? { ...item, plan: next } : item),
			() => planStar(seriesId, on),
		);
	}

	function reorder(seriesIds: ReadonlyArray<number>): void {
		const places = new Map(seriesIds.map((id, position) => [id, position]));
		void save(
			(item) => {
				const position = places.get(item.seriesId);
				return position === undefined ? item : { ...item, plan: { position, starred: item.plan?.starred ?? false } };
			},
			() => planReorder(mode, seriesIds),
		);
	}

	return { items, failed: isError, busy: isFetching, refresh: () => void refetch(), star, reorder };
}
