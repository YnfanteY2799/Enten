import {
	releasePrefsOptions,
	RULES_KEY,
	ruleLogOptions,
	ruleOptions,
	rulesAnswer,
	rulesListOptions,
	rulesRemove,
	rulesRestore,
	rulesRunNow,
	rulesSave,
	type FollowRule,
	type ReleasePrefs,
	type RuleDecision,
	type RulesEvent,
} from "@/api/Rules/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { showToast } from "@/stores/undoStore.ts";
import { LIBRARY_KEY } from "@/api/Library/index.ts";
import { openAsks } from "./words.ts";
import { useState } from "react";

import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

/** What the backend says in a code of its own. The rest has a message. */
const KNOWN = new Set(["release_gone", "not_taken", "disk_reserve", "no_source"]);

/** Why something with a rule did not work, in words. */
export function ruleErrorText(cause: unknown, t: IntlState["t"]): string {
	const code = ipcCode(cause);
	return code && KNOWN.has(code) ? t(`rules.error.${code}`) : ipcMessage(cause, t("undo.failed"));
}

export type RuleModel = {
	/** `undefined` until it is known, `null` when the series is not followed. */
	rule: FollowRule | null | undefined;
	/** The defaults of the mode. */
	base: ReleasePrefs | undefined;
	/** Newest first. */
	log: ReadonlyArray<RuleDecision>;
	/** What waits for a yes or a no. */
	asks: ReadonlyArray<RuleDecision>;
	/** Its own sources do not answer, and the ones behind them are asked. */
	onBackup: boolean;
	/** A look is running. */
	looking: boolean;
	/** The question that is being answered. */
	answering: number | null;
	/** Throws what the backend says, for the dialog to show. */
	save: (rule: FollowRule) => Promise<void>;
	rest: (resting: boolean) => void;
	unfollow: () => void;
	lookNow: () => void;
	answer: (decision: RuleDecision, take: boolean) => void;
};

/**
 * The rule of a series, what it did, and what can be done with it.
 *
 * @example
 * ```ts
 * const follow = useRule("anime", 7, "Frieren");
 * follow.unfollow();
 * ```
 */
export default function useRule(mode: Mode, seriesId: number, name: string): RuleModel {
	// State
	const [looking, setLooking] = useState<boolean>(false);
	const [answering, setAnswering] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const known = isTauriRuntime() && seriesId > 0;
	const { data: rule } = useQuery({ ...ruleOptions(mode, seriesId), enabled: known });
	const { data: base } = useQuery({ ...releasePrefsOptions(mode, null), enabled: known });
	const { data: log = [] } = useQuery({ ...ruleLogOptions(mode, seriesId), enabled: known && Boolean(rule) });

	const { data: onBackup = false } = useQuery({
		...rulesListOptions(mode),
		enabled: known && Boolean(rule?.backupSourceIds.length),
		select: (rows) => rows.some((row) => row.rule.seriesId === seriesId && row.onBackup),
	});

	useTauriEvent<RulesEvent>("enten:rules", (event) => {
		if (event.mode !== mode) return;
		setLooking(event.state === "looking");
		if (event.state === "done") void refresh();
	});

	// Functions
	function refresh(): Promise<void> {
		return client.invalidateQueries({ queryKey: [RULES_KEY, mode] });
	}

	function failed(cause: unknown): void {
		showToast({ key: `rule-${String(seriesId)}`, tone: "error", text: t("rules.failed", { name, error: ruleErrorText(cause, t) }) });
	}

	async function save(next: FollowRule): Promise<void> {
		const saved = await rulesSave(next);
		client.setQueryData(ruleOptions(mode, seriesId).queryKey, saved);
		// The series may have joined the library.
		void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		void refresh();
	}

	function rest(resting: boolean): void {
		if (!rule) return;
		save({ ...rule, enabled: !resting }).catch(failed);
	}

	async function restore(): Promise<void> {
		await rulesRestore(seriesId);
		await refresh();
	}

	async function remove(): Promise<void> {
		await rulesRemove(seriesId);
		client.setQueryData(ruleOptions(mode, seriesId).queryKey, null);
		showToast({ key: `rule-${String(seriesId)}`, text: t("rules.unfollowed", { name }), undo: () => void restore().catch(failed) });
		await refresh();
	}

	async function reply({ id }: RuleDecision, take: boolean): Promise<void> {
		if (id === null || answering !== null) return;
		setAnswering(id);
		try {
			await rulesAnswer(id, take);
			if (take) showToast({ key: `rule-${String(seriesId)}`, tone: "done", text: t("rules.answered", { name }) });
		} catch (cause) {
			failed(cause);
		}
		setAnswering(null);
		await refresh();
	}

	return {
		log,
		rule,
		base,
		save,
		rest,
		onBackup,
		answering,
		asks: openAsks(log),
		looking: looking && Boolean(rule?.enabled),
		unfollow: () => void remove().catch(failed),
		answer: (decision, take) => void reply(decision, take),
		lookNow: () => {
			setLooking(true);
			rulesRunNow(mode, seriesId).catch((cause: unknown) => {
				setLooking(false);
				failed(cause);
			});
		},
	};
}
