import { LIBRARY_KEY, libraryListOptions, libraryRemove, librarySet, seriesOpen } from "@/api/Library/index.ts";
import { RULES_KEY, ruleOptions, rulesRemove, rulesRestore, rulesSave } from "@/api/Rules/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { ruleErrorText } from "@/components/pages/Following/utils/useRule.ts";
import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { dismissToast, showToast } from "@/stores/undoStore.ts";
import { useRef, useState } from "react";

import type { Edited } from "@/components/pages/Following/parts/rule/RuleEditor.tsx";
import type { NextOut } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

export type FollowFrom = {
	/** The series whose rule is open. Kept while the dialog closes, so it does not go empty on its way out. */
	edited: Edited | null;
	isOpen: boolean;
	close: () => void;
	/** The `seriesKey` of those that are being changed. */
	busy: ReadonlySet<string>;
	/** Follows it with the defaults of the mode, or wakes the rule that it has. */
	follow: (series: SeriesCard, next: NextOut | null) => void;
	unfollow: (series: SeriesCard) => void;
	plan: (series: SeriesCard) => void;
	/** `planned`: it is in the plan. `free`: it is not in the library. `null`: it has another status, or it is not known yet. */
	planOf: (series: SeriesCard) => "planned" | "free" | null;
};

/**
 * Follows and plans series from a card, in one press with an Undo. One that has no row yet gets it from its tracker first.
 *
 * Trap: a rule that rests looks like none on a card. It is woken as it was, since the defaults would write over it.
 *
 * Trap: a toast that takes the place of another keeps the first Undo. Here the last one counts, so the old toast goes first.
 *
 * @example
 * ```tsx
 * const follow = useFollowFrom("anime");
 * <button type="button" onClick={(): void => follow.follow(series, next)} />
 * ```
 */
export default function useFollowFrom(mode: Mode): FollowFrom {
	// Refs
	/** Unfollowed on this visit. *Follow* brings their rule back as it was, like the Undo that may be gone by now. */
	const goneRef = useRef<Set<number>>(new Set());

	// State
	const [edited, setEdited] = useState<Edited | null>(null);
	const [isOpen, setIsOpen] = useState<boolean>(false);
	const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data: library } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const statuses = new Map((library ?? []).map((item) => [seriesKey(item), item.status]));

	// Functions
	async function refresh(): Promise<void> {
		await Promise.all([[LIBRARY_KEY, mode], [RULES_KEY, mode], ["series-season"]].map((queryKey) => client.invalidateQueries({ queryKey })));
	}

	/** One change of a series at a time. What it fails with is said, and what is shown is read again either way. */
	async function change(series: SeriesCard, work: (id: number) => Promise<void>): Promise<void> {
		const key = seriesKey(series);
		if (busy.has(key)) return;
		setBusy((prev) => new Set(prev).add(key));
		try {
			await work(series.seriesId ?? (await seriesOpen(mode, refOf(series))).id);
		} catch (cause) {
			showToast({ key: `follow-${key}`, tone: "error", text: t("rules.failed", { name: series.title, error: ruleErrorText(cause, t) }) });
		}
		await refresh();
		setBusy((prev) => new Set([...prev].filter((one) => one !== key)));
	}

	/** Undo of any of them. */
	async function takeBack(name: string, work: () => Promise<unknown>): Promise<void> {
		try {
			await work();
		} catch (cause) {
			showToast({ key: "series-edit", tone: "error", text: t("library.edit.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
		}
		await refresh();
	}

	const follow = (series: SeriesCard, next: NextOut | null): Promise<void> =>
		change(series, async (id) => {
			const { title: name } = series;
			const key = seriesKey(series);
			const [rule, shelf] = await Promise.all([
				client.fetchQuery({ ...ruleOptions(mode, id), staleTime: 0 }),
				client.fetchQuery({ ...libraryListOptions(mode), staleTime: 0 }),
			]);
			const isNew = !shelf.some(({ seriesId }) => seriesId === id);
			if (!rule && goneRef.current.has(id)) await rulesRestore(id);
			else
				await rulesSave(
					rule ? { ...rule, enabled: true } : { seriesId: id, enabled: true, names: [], sourceIds: [], backupSourceIds: [], startFrom: null, prefs: null },
				);
			dismissToast(`follow-${key}`);
			showToast({
				key: `follow-${key}`,
				tone: "done",
				text: t("calendar.followed", { name }),
				undo: () =>
					void takeBack(name, async () => {
						if (rule) await rulesSave(rule);
						else await rulesRemove(id);
						if (isNew) await libraryRemove(id, false);
					}),
				action: {
					label: t("rules.following.hint"),
					run: () => {
						setEdited({ seriesId: id, name, next });
						setIsOpen(true);
					},
				},
			});
		});

	const unfollow = (series: SeriesCard): Promise<void> =>
		change(series, async (id) => {
			await rulesRemove(id);
			goneRef.current.add(id);
			dismissToast(`follow-${seriesKey(series)}`);
			showToast({
				key: `follow-${seriesKey(series)}`,
				text: t("rules.unfollowed", { name: series.title }),
				undo: () => void takeBack(series.title, () => rulesRestore(id)),
			});
		});

	const plan = (series: SeriesCard): Promise<void> =>
		change(series, async (id) => {
			await librarySet(id, { status: "planning" });
			showToast({
				key: `plan-${seriesKey(series)}`,
				tone: "done",
				text: t("library.edit.moved", { name: series.title, status: t("library.status.planning", { mode }) }),
				undo: () => void takeBack(series.title, () => libraryRemove(id, false)),
			});
		});

	function planOf(series: SeriesCard): "planned" | "free" | null {
		if (!library) return null;
		const status = statuses.get(seriesKey(series));
		if (status === undefined) return "free";
		return status === "planning" ? "planned" : null;
	}

	return {
		edited,
		isOpen,
		busy,
		planOf,
		close: () => setIsOpen(false),
		follow: (series, next) => void follow(series, next),
		unfollow: (series) => void unfollow(series),
		plan: (series) => void plan(series),
	};
}
