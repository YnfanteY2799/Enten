import { sourcesCheck, sourcesHealthOptions, type Source, type SourceCheckResult, type SourceHealthSnapshot } from "@/api/Sources/index.ts";
import { appendSparkHistory, softHealthFromCheck, sparkHeightFromCheck } from "./index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import useSourcesRefresh from "./useSourcesRefresh.ts";
import { useMemo, useState } from "react";

import type { Mode } from "@/types/common.ts";

/** Checks the backend keeps per source. */
const HISTORY_CHECKS = 24;

export type SourceChecks = {
	/** Sources that have not answered the running check yet. */
	checkingIds: Array<string>;
	/** Last check result by source id, in words. `*` holds a failure of the whole check. */
	notes: Record<string, string>;
	/** Some source has been checked, now or in an earlier session. */
	checkedOnce: boolean;
	healthById: Record<string, SourceHealthSnapshot>;
	/** Spark bars by source id. */
	historyById: Record<string, ReadonlyArray<number>>;
	checkOne: (id: string) => Promise<void>;
	/** Check every enabled source. Ignored while a check runs. */
	checkAll: () => Promise<void>;
	/** Check the picked sources. Ignored while a check runs. */
	checkMany: (ids: ReadonlyArray<string>) => Promise<void>;
};

function checkNote(row: SourceCheckResult): string {
	if (row.ok) return `${row.latencyMs ?? 0} ms`;
	return row.error?.trim() || "Did not answer";
}

/** The health snapshot after one more check, so the row updates before the backend is asked again. */
function withCheck(prev: SourceHealthSnapshot | undefined, row: SourceCheckResult): SourceHealthSnapshot {
	const latency = row.latencyMs ?? null;
	const prevCount = prev?.checkCount ?? 0;
	const checkCount = Math.min(HISTORY_CHECKS, prevCount + 1);
	const answered = Math.round(((prev?.answeredPct ?? 0) * prevCount) / 100) + (row.ok ? 1 : 0);
	return {
		id: row.id,
		checkCount,
		lastOk: row.ok,
		checkedAt: Math.floor(Date.now() / 1000),
		lastLatencyMs: row.ok ? latency : null,
		answeredPct: Math.round((answered * 100) / checkCount),
		medianMs: (row.ok ? latency : null) ?? prev?.medianMs ?? null,
		lastError: row.ok ? null : (row.error ?? prev?.lastError ?? null),
		history: appendSparkHistory(prev?.history, sparkHeightFromCheck(row.ok, row.latencyMs)),
	};
}

/**
 * Source checks and the health they leave behind. Each answer patches its row as it arrives on `enten:source-health`.
 *
 * Trap: nothing here runs on its own. Opening the page must not hit the network.
 *
 * @example
 * ```ts
 * const checks = useSourceChecks(mode, sources);
 * void checks.checkOne(source.id);
 * ```
 */
export default function useSourceChecks(mode: Mode, sources: ReadonlyArray<Source>): SourceChecks {
	// State
	const [checkingIds, setCheckingIds] = useState<Array<string>>([]);
	const [notes, setNotes] = useState<Record<string, string>>({});
	const [everChecked, setEverChecked] = useState<boolean>(false);

	// Hooks
	const queryClient = useQueryClient();
	const { refreshSources } = useSourcesRefresh(mode);
	const { data: healthRows } = useQuery({ ...sourcesHealthOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const healthById = useMemo((): Record<string, SourceHealthSnapshot> => Object.fromEntries((healthRows ?? []).map((row) => [row.id, row])), [healthRows]);
	const historyById = useMemo(
		(): Record<string, ReadonlyArray<number>> => Object.fromEntries((healthRows ?? []).map((row) => [row.id, row.history])),
		[healthRows],
	);

	// Constants
	const checkedOnce = everChecked || (healthRows ?? []).some((row) => row.checkedAt > 0);

	// Memoized Functions
	useTauriEvent<SourceCheckResult>("enten:source-health", (row) => {
		const health = softHealthFromCheck(row.ok, row.latencyMs);
		setEverChecked(true);
		setNote(row.id, checkNote(row));
		setCheckingIds((prev) => prev.filter((id) => id !== row.id));

		queryClient.setQueryData<Array<SourceHealthSnapshot>>(["sources-health", mode], (prev = []) => {
			const existing = prev.find((snap) => snap.id === row.id);
			const next = withCheck(existing, row);
			return existing ? prev.map((snap) => (snap === existing ? next : snap)) : [...prev, next];
		});
		queryClient.setQueryData<Array<Source>>(["sources", mode], (prev = []) => prev.map((source) => (source.id === row.id ? { ...source, health } : source)));
	});

	// Functions
	function setNote(id: string, note: string): void {
		setNotes((prev) => ({ ...prev, [id]: note }));
	}

	async function checkOne(id: string): Promise<void> {
		try {
			await sourcesCheck([id]);
			refreshSources();
		} catch (cause) {
			setCheckingIds((prev) => prev.filter((busy) => busy !== id));
			setNote(id, ipcMessage(cause, "Check failed"));
		}
	}

	/** `request` goes to the backend, which reads an empty list as "every enabled source". */
	async function runCheck(ids: ReadonlyArray<string>, request: ReadonlyArray<string>, failure: string): Promise<void> {
		if (ids.length === 0 || checkingIds.length > 0) return;
		setCheckingIds([...ids]);
		try {
			await sourcesCheck(request);
			refreshSources();
		} catch (cause) {
			setNote("*", ipcMessage(cause, failure));
		} finally {
			setCheckingIds([]);
		}
	}

	function checkMany(ids: ReadonlyArray<string>): Promise<void> {
		return runCheck(ids, ids, "Check failed");
	}

	function checkAll(): Promise<void> {
		const enabled = sources.filter((source) => source.enabled).map((source) => source.id);
		return runCheck(enabled, [], "Check all failed");
	}

	return { checkingIds, notes, checkedOnce, healthById, historyById, checkOne, checkAll, checkMany };
}
