import { queueAdd, queueOptions, queueSet, type Queued } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { PlayTarget } from "@/stores/playerStore.ts";

/**
 * What *Watch* opens for an episode of the queue. `null`: it is not on this computer.
 *
 * @example
 * ```ts
 * const target = targetOfQueued(queue[0]);
 * ```
 */
export function targetOfQueued({ fileId, seriesId, series, cover, kind, number, title }: Queued): PlayTarget | null {
	return fileId === null ? null : { fileId, seriesId, series, cover, unit: { kind, number }, name: title, path: null };
}

/** The first of the queue that is here, and not the file that plays or just ended. */
export function firstOf(queue: ReadonlyArray<Queued>, but: number | null): Queued | null {
	return queue.find(({ fileId }) => fileId !== null && fileId !== but) ?? null;
}

type Queue = {
	queue: ReadonlyArray<Queued>;
	has: (unitId: number) => boolean;
	/** `name`: what the toast calls it. */
	add: (unitIds: ReadonlyArray<number>, first: boolean, name: string) => void;
	remove: (unitId: number, name: string) => void;
	order: (unitIds: ReadonlyArray<number>) => void;
	clear: () => void;
};

/**
 * The play queue (D-93): episodes of any series, in the order to watch them. Every change can be taken back.
 *
 * @example
 * ```ts
 * const { queue, add } = useQueue();
 * ```
 */
export default function useQueue(): Queue {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data: queue = [] } = useQuery({ ...queueOptions, enabled: isTauriRuntime() });

	// Constants
	const ids = queue.map(({ unitId }) => unitId);

	// Functions
	async function change(work: Promise<null>, next: ReadonlyArray<Queued> | null, said: string | null): Promise<void> {
		if (next) client.setQueryData(queueOptions.queryKey, next);
		try {
			await work;
			if (said) showToast({ key: "queue", tone: "done", text: said, undo: () => void change(queueSet(ids), queue, null) });
		} catch (cause) {
			showToast({ key: "queue", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
		await client.invalidateQueries({ queryKey: queueOptions.queryKey });
	}

	return {
		queue,
		has: (unitId) => ids.includes(unitId),
		add: (unitIds, first, name) => void change(queueAdd(unitIds, first), null, t(first ? "queue.did.next" : "queue.did.add", { name })),
		remove: (unitId, name) => {
			const left = queue.filter((one) => one.unitId !== unitId);
			void change(queueSet(left.map((one) => one.unitId)), left, t("queue.did.remove", { name }));
		},
		order: (unitIds) => {
			const next = unitIds.flatMap((id) => queue.find((one) => one.unitId === id) ?? []);
			void change(queueSet(unitIds), next, null);
		},
		clear: () => void change(queueSet([]), [], t("queue.did.clear", { count: ids.length })),
	};
}
