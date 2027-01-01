import {
	followingOverviewOptions,
	followingSeen,
	releasePrefsOptions,
	rulesAnswer,
	RULES_KEY,
	rulesListOptions,
	rulesRemove,
	rulesRestore,
	rulesRunNow,
	rulesSave,
	type FollowingOverview,
	type ReleasePrefs,
	type RuleDecision,
	type RuleRow,
	type RulesEvent,
} from "@/api/Rules/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { ruleErrorText } from "./useRule.ts";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

export type FollowingModel = {
	/** `undefined` until it is known. */
	overview: FollowingOverview | undefined;
	rows: ReadonlyArray<RuleRow> | undefined;
	/** The defaults of the mode. */
	base: ReleasePrefs | undefined;
	error: string | null;
	retry: () => void;
	/** A look is running. */
	looking: boolean;
	/** The question that is being answered. */
	answering: number | null;
	runNow: () => void;
	markSeen: () => void;
	answer: (decision: RuleDecision, name: string, take: boolean) => void;
	rest: (row: RuleRow, resting: boolean) => void;
	unfollow: (row: RuleRow) => void;
};

/**
 * Everything the Following page shows of a mode, and what it can do.
 *
 * @example
 * ```ts
 * const following = useFollowing("anime");
 * following.runNow();
 * ```
 */
export default function useFollowing(mode: Mode): FollowingModel {
	// State
	const [looking, setLooking] = useState<Mode | null>(null);
	const [answering, setAnswering] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const enabled = isTauriRuntime();
	const overview = useQuery({ ...followingOverviewOptions(mode), enabled });
	const rows = useQuery({ ...rulesListOptions(mode), enabled });
	const { data: base } = useQuery({ ...releasePrefsOptions(mode, null), enabled });

	// The lists are read again by the sidebar, which hears of it on every page.
	useTauriEvent<RulesEvent>("enten:rules", (event) => {
		if (event.state === "looking") setLooking(event.mode);
		else setLooking((prev) => (prev === event.mode ? null : prev));
	});

	// Constants
	const broken = overview.error ?? rows.error;

	// Functions
	function refresh(): Promise<void> {
		return client.invalidateQueries({ queryKey: [RULES_KEY, mode] });
	}

	function failed(name: string, cause: unknown): void {
		showToast({ key: `rule-${name}`, tone: "error", text: t("rules.failed", { name, error: ruleErrorText(cause, t) }) });
	}

	function runNow(): void {
		setLooking(mode);
		rulesRunNow(mode, null).catch((cause: unknown) => {
			setLooking(null);
			failed(t("nav.following"), cause);
		});
	}

	function markSeen(): void {
		const { queryKey } = followingOverviewOptions(mode);
		client.setQueryData(queryKey, (prev) => prev && { ...prev, fresh: [] });
		followingSeen(mode)
			.catch((cause: unknown) => failed(t("nav.following"), cause))
			.finally(() => void client.invalidateQueries({ queryKey }));
	}

	async function reply({ id }: RuleDecision, name: string, take: boolean): Promise<void> {
		if (id === null || answering !== null) return;
		setAnswering(id);
		try {
			await rulesAnswer(id, take);
			if (take) showToast({ key: `rule-${name}`, tone: "done", text: t("rules.answered", { name }) });
		} catch (cause) {
			failed(name, cause);
		}
		await refresh();
		setAnswering(null);
	}

	async function remove({ series: { title }, rule: { seriesId } }: RuleRow): Promise<void> {
		await rulesRemove(seriesId);
		showToast({
			key: `rule-${title}`,
			text: t("rules.unfollowed", { name: title }),
			undo: () =>
				void rulesRestore(seriesId)
					.then(refresh)
					.catch((cause: unknown) => failed(title, cause)),
		});
		await refresh();
	}

	return {
		base,
		runNow,
		markSeen,
		answering,
		rows: rows.data,
		overview: overview.data,
		looking: looking === mode,
		error: broken ? ipcMessage(broken, t("undo.failed")) : null,
		retry: () => void refresh(),
		answer: (decision, name, take) => void reply(decision, name, take),
		unfollow: (row) => void remove(row).catch((cause: unknown) => failed(row.series.title, cause)),
		rest: ({ rule, series: { title } }, resting) =>
			void rulesSave({ ...rule, enabled: !resting })
				.then(refresh)
				.catch((cause: unknown) => failed(title, cause)),
	};
}
