import {
	sourcesCheck,
	sourcesHealthOptions,
	sourcesListOptions,
	type HealthCheck,
	type Source,
	type SourceCheckResult,
	type SourceHealthSnapshot,
} from "@/api/Sources/index.ts";
import { appendSparkHistory, HEALTH_RING, RECENT_CHECKS, softHealthFromCheck, sparkHeightFromCheck, isAsked } from "./index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import useSourcesRefresh from "./useSourcesRefresh.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState } from "react";

import type { Mode } from "@/types/common.ts";

export type SourceChecks = {
	/** Sources that have not answered the running check yet. */
	checkingIds: Array<string>;
	/** Last check result by source id, in words. */
	notes: Record<string, string>;
	/** Some source has been checked, now or in an earlier session. */
	checkedOnce: boolean;
	healthById: Record<string, SourceHealthSnapshot>;
	checkOne: (id: string) => Promise<void>;
	/** Check every enabled source. Ignored while a check runs. */
	checkAll: () => Promise<void>;
	/** Check the picked sources. Ignored while a check runs. */
	checkMany: (ids: ReadonlyArray<string>) => Promise<void>;
	/** How far a running *Check all* or bulk check has come; `null` while none runs. */
	progress: { done: number; total: number } | null;
};

/** Empty when it failed without a reason: the row already says it is not answering. */
function checkNote(row: SourceCheckResult): string {
	if (row.ok) return `${row.latencyMs ?? 0} ms`;
	return row.error?.trim() ?? "";
}

/** The middle answer time of the checks that answered, the way `sources/health.rs` takes it. */
function medianLatency(checks: ReadonlyArray<HealthCheck>): number | null {
	const sorted = checks
		.flatMap((check) => (check.ok && check.latencyMs !== null && check.latencyMs !== undefined ? [check.latencyMs] : []))
		.sort((a, b) => a - b);
	return sorted.length === 0 ? null : (sorted[Math.floor(sorted.length / 2)] ?? null);
}

/** The health snapshot after one more check, so the row updates before the backend is asked again. */
function withCheck(prev: SourceHealthSnapshot | undefined, row: SourceCheckResult): SourceHealthSnapshot {
	const latency = row.latencyMs ?? null;
	const at = Math.floor(Date.now() / 1000);
	const base = {
		id: row.id,
		lastOk: row.ok,
		checkedAt: at,
		lastLatencyMs: row.ok ? latency : null,
		lastError: row.ok ? null : (row.error ?? prev?.lastError ?? null),
		lastReason: row.ok ? null : (row.reason ?? (row.error ? null : prev?.lastReason) ?? null),
		history: appendSparkHistory(prev?.history, sparkHeightFromCheck(row.ok, row.latencyMs)),
	};
	// With the stored checks at hand, every figure is counted again from the newest of them, as `sources/health.rs` does.
	if (prev === undefined || prev.checks !== undefined) {
		const checks = [
			...(prev?.checks ?? []),
			{ at, ok: row.ok, latencyMs: latency, error: row.ok ? null : (row.error ?? null), reason: row.ok ? null : (row.reason ?? null) },
		].slice(-HEALTH_RING);
		const recent = checks.slice(-RECENT_CHECKS);
		const answered = recent.filter((check) => check.ok).length;
		return { ...base, checks, checkCount: recent.length, answeredPct: Math.round((answered * 100) / recent.length), medianMs: medianLatency(recent) };
	}
	const prevCount = prev.checkCount ?? 0;
	const checkCount = Math.min(RECENT_CHECKS, prevCount + 1);
	const answered = Math.round(((prev.answeredPct ?? 0) * prevCount) / 100) + (row.ok ? 1 : 0);
	return { ...base, checkCount, answeredPct: Math.round((answered * 100) / checkCount), medianMs: (row.ok ? latency : null) ?? prev.medianMs ?? null };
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
	/** Sources a running check started with; 0 while none runs. */
	const [runTotal, setRunTotal] = useState<number>(0);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	const { refreshSources } = useSourcesRefresh(mode);
	const { data: healthRows } = useQuery({ ...sourcesHealthOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const healthById = useMemo((): Record<string, SourceHealthSnapshot> => Object.fromEntries((healthRows ?? []).map((row) => [row.id, row])), [healthRows]);

	// Constants
	const checkedOnce = everChecked || (healthRows ?? []).some((row) => row.checkedAt > 0);
	const progress = runTotal > 0 ? { done: runTotal - checkingIds.length, total: runTotal } : null;

	// Memoized Functions
	useTauriEvent<SourceCheckResult>("enten:source-health", (row) => {
		const health = softHealthFromCheck(row.ok, row.latencyMs);
		setEverChecked(true);
		setNote(row.id, checkNote(row));
		setCheckingIds((prev) => prev.filter((id) => id !== row.id));

		queryClient.setQueryData(sourcesHealthOptions(mode).queryKey, (prev = []) => {
			const existing = prev.find((snap) => snap.id === row.id);
			const next = withCheck(existing, row);
			return existing ? prev.map((snap) => (snap === existing ? next : snap)) : [...prev, next];
		});
		queryClient.setQueriesData<Array<Source>>({ queryKey: sourcesListOptions(mode).queryKey }, (prev) =>
			prev?.map((source) => (source.id === row.id ? { ...source, health } : source)),
		);
	});

	// Functions
	function setNote(id: string, note: string): void {
		setNotes((prev) => ({ ...prev, [id]: note }));
	}

	/** The check itself could not run, so no source has an answer to show. */
	function sayFailed(cause: unknown): void {
		showToast({ key: "sources-check", tone: "error", text: ipcMessage(cause, t("sources.row.checkFailed")) });
	}

	async function checkOne(id: string): Promise<void> {
		try {
			await sourcesCheck([id]);
			refreshSources();
		} catch (cause) {
			setCheckingIds((prev) => prev.filter((busy) => busy !== id));
			sayFailed(cause);
		}
	}

	/** `request` goes to the backend, which reads an empty list as "every source Search asks". */
	async function runCheck(ids: ReadonlyArray<string>, request: ReadonlyArray<string>): Promise<void> {
		if (ids.length === 0 || checkingIds.length > 0) return;
		setCheckingIds([...ids]);
		setRunTotal(ids.length);
		try {
			await sourcesCheck(request);
			refreshSources();
		} catch (cause) {
			sayFailed(cause);
		} finally {
			setCheckingIds([]);
			setRunTotal(0);
		}
	}

	function checkMany(ids: ReadonlyArray<string>): Promise<void> {
		return runCheck(ids, ids);
	}

	function checkAll(): Promise<void> {
		const asked = sources.filter(isAsked).map((source) => source.id);
		return runCheck(asked, []);
	}

	return { checkingIds, notes, checkedOnce, healthById, checkOne, checkAll, checkMany, progress };
}
