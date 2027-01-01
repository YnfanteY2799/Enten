import { sourcesListOptions, sourcesPageOptions, sourcesRemove, sourcesReorder, sourcesSetEnabled, type Source } from "@/api/Sources/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { undoToast } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import useSourcesRefresh from "./useSourcesRefresh.ts";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

type UseSourceActionsOptions = {
	mode: Mode;
	sources: ReadonlyArray<Source>;
	onRemoved: (id: string) => void;
	/** F87: a source that followed titles name gets *Move titles* on its remove toast, which takes the remove back first. */
	onMoveTitles?: (id: string) => void;
};

export type SourceActions = {
	/** Source whose own action is running. */
	busyId: string | null;
	/** Leaves the list now; the real remove waits for the undo toast to run out (F170). */
	remove: (id: string) => void;
	reorder: (ids: ReadonlyArray<string>) => Promise<void>;
	/** One undo toast for all of them. */
	removeMany: (ids: ReadonlyArray<string>) => void;
	move: (id: string, direction: -1 | 1) => Promise<void>;
	/** *Ask first* on the sheet: to the top of Search's order. */
	moveToFront: (id: string) => Promise<void>;
	/** `untilItAnswers` rests it only until the schedule finds it answering again. */
	setEnabled: (id: string, enabled: boolean, untilItAnswers?: boolean) => Promise<void>;
	setManyEnabled: (ids: ReadonlyArray<string>, enabled: boolean, untilItAnswers?: boolean) => Promise<void>;
	/** Mark a source busy while `work` runs. */
	runWithBusy: (id: string, work: () => Promise<void>) => Promise<void>;
};

/**
 * Turn sources on or off, remove them, and change their order, one by one or in bulk.
 *
 * @example
 * ```ts
 * const actions = useSourceActions({ mode, sources, onRemoved: closeSheet });
 * void actions.setEnabled(source.id, false);
 * ```
 */
export default function useSourceActions({ mode, sources, onRemoved, onMoveTitles }: UseSourceActionsOptions): SourceActions {
	// State
	const [busyId, setBusyId] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	const { refreshSources } = useSourcesRefresh(mode);

	// Functions
	async function runWithBusy(id: string, work: () => Promise<void>): Promise<void> {
		setBusyId(id);
		try {
			await work();
		} finally {
			setBusyId(null);
		}
	}

	function setEnabled(id: string, enabled: boolean, untilItAnswers = false): Promise<void> {
		return runWithBusy(id, async () => {
			if (isTauriRuntime()) await sourcesSetEnabled(id, enabled, untilItAnswers);
			else {
				queryClient.setQueryData(sourcesPageOptions(mode).queryKey, (prev = []) => prev.map((source) => (source.id === id ? { ...source, enabled } : source)));
			}
			refreshSources();
		});
	}

	async function setManyEnabled(ids: ReadonlyArray<string>, enabled: boolean, untilItAnswers = false): Promise<void> {
		// Settled, not all: one failure must not hold back the refresh for the rest.
		await Promise.allSettled(ids.map((id) => sourcesSetEnabled(id, enabled, untilItAnswers)));
		refreshSources();
	}

	function forget(ids: ReadonlyArray<string>): void {
		const gone = new Set(ids);
		// Both lists of the mode: the page's, and the one every other screen reads.
		queryClient.setQueriesData<Array<Source>>({ queryKey: sourcesListOptions(mode).queryKey }, (prev) => prev?.filter((source) => !gone.has(source.id)));
		refreshSources();
	}

	function remove(id: string): void {
		const source = sources.find((one) => one.id === id);
		const name = source?.name ?? id;
		const moveTitles = onMoveTitles && (source?.titleCount ?? 0) > 0 ? onMoveTitles : null;
		onRemoved(id);
		const toastId = removeLater({
			key: `source-${id}`,
			text: t("undo.removed", { name }),
			remove: async () => {
				if (isTauriRuntime()) await sourcesRemove(id);
			},
			forget: () => forget([id]),
			failed: (cause) => t("undo.removeFailed", { name, error: ipcMessage(cause, t("undo.failed")) }),
			// Undone first, so the toast's close after the button finds nothing to remove.
			action: moveTitles
				? {
						label: t("sources.move.action"),
						run: (): void => {
							undoToast(toastId);
							moveTitles(id);
						},
					}
				: undefined,
		});
	}

	function removeMany(ids: ReadonlyArray<string>): void {
		if (ids.length === 0) return;
		for (const id of ids) onRemoved(id);
		removeLater({
			key: `sources-${ids.join(",")}`,
			hides: ids.map((id) => `source-${id}`),
			text: t("undo.removedSources", { count: ids.length }),
			// Settled, not all: one failure must not hold back the rest.
			remove: async () => {
				if (!isTauriRuntime()) return;
				const results = await Promise.allSettled(ids.map((id) => sourcesRemove(id)));
				const failed = results.find((result) => result.status === "rejected");
				if (failed) throw failed.reason;
			},
			forget: () => forget(ids),
			failed: (cause) => t("undo.removeFailedSources", { error: ipcMessage(cause, t("undo.failed")) }),
		});
	}

	async function reorder(ids: ReadonlyArray<string>): Promise<void> {
		await sourcesReorder(mode, [...ids]);
		refreshSources();
	}

	async function move(id: string, direction: -1 | 1): Promise<void> {
		const ids = [...sources].sort((a, b) => a.priority - b.priority).map((source) => source.id);
		const index = ids.indexOf(id);
		const other = ids[index + direction];
		if (index < 0 || other === undefined) return;
		ids[index + direction] = id;
		ids[index] = other;
		await runWithBusy(id, () => reorder(ids));
	}

	async function moveToFront(id: string): Promise<void> {
		const ids = [...sources].sort((a, b) => a.priority - b.priority).map((source) => source.id);
		if (ids[0] === id || !ids.includes(id)) return;
		await runWithBusy(id, () => reorder([id, ...ids.filter((one) => one !== id)]));
	}

	return { busyId, remove, reorder, removeMany, move, moveToFront, setEnabled, setManyEnabled, runWithBusy };
}
