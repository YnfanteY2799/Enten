import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { SOURCES_KEYS, sourcesCheck } from "@/api/Sources/index.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { secondsValue, type LaneInk } from "./answerLine.ts";

import type { Source, SourceHealthSnapshot, SourceHealthState } from "@/api/Sources/index.ts";
import type { SearchHit, SourceAnswer } from "@/api/Search/index.ts";

export type AnswerLaneData = {
	id: string;
	name: string;
	/** The source's kind (RSS, Torznab…), or `null` when the source is not in the list any more. */
	kind: Source["type"] | null;
	/** How it has been answering lately, for the tile before a search. */
	health: SourceHealthState | null;
	ink: LaneInk;
	ms: number | null;
	/** When its search or test started. */
	startedAt: number | null;
	rows: number;
	timeout: boolean;
	/** The reading comes from a test, not from the search. */
	tested: boolean;
	/** In order (F84): still waiting its turn, or never asked because an earlier source found the title. */
	turn: "waiting" | "skipped" | null;
};

/** One test of one source: running, or how it went. */
type Test = { state: "asking" | "answered" | "failed"; startedAt: number; ms: number | null };

type SourceAnswersInput = {
	/** The mode's sources, in the user's order. */
	sources: ReadonlyArray<Source>;
	/** Past checks, for the lanes before the first search. */
	health: ReadonlyArray<SourceHealthSnapshot>;
	answers: ReadonlyArray<SourceAnswer>;
	startedAt: number | null;
	items: ReadonlyArray<SearchHit>;
};

/** How the sources answer, read once on the page for the card beside it (the figures and the lanes). */
export type SourceAnswersView = {
	lanes: ReadonlyArray<AnswerLaneData>;
	/** A search ran (its answers replace the usual times). */
	searched: boolean;
	/** The search is still out. */
	searching: boolean;
	/** Some lane is still out: a search or a test. The clocks run. */
	asking: boolean;
	answeredCount: number;
	/** Share of past checks that got an answer, or `null` before any check. */
	answeredPct: number | null;
	/** Asks these sources now, one light request each. */
	test: (ids: ReadonlyArray<string>) => void;
	/** The large figure in milliseconds at `now` (`null` = nothing to show), and its label. */
	figure: (now: number) => { ms: number | null; label: string };
	/** The lane's reading on the right: "0.8 s · 42 rows", "asking…". */
	reading: (lane: AnswerLaneData) => string;
	/** One sentence about the whole chart. */
	summary: () => string;
};

/** How often a clock moves while sources are out. One decimal changes ten times a second. */
const CLOCK_MS = 100;

const INK: Record<SourceAnswer["state"], LaneInk> = {
	asking: "asking",
	answered: "answered",
	failed: "failed",
	timeout: "failed",
	waiting: "none",
	skipped: "none",
};

/** Rows in the results that this source found, its own or folded in from another source. */
function rowsFrom(items: ReadonlyArray<SearchHit>, id: string): number {
	return items.reduce((sum, hit) => sum + (hit.sourceId === id || hit.alsoOn.includes(id) ? 1 : 0), 0);
}

export function longestMs(lanes: ReadonlyArray<AnswerLaneData>): number {
	return lanes.reduce((most, lane) => Math.max(most, lane.ms ?? 0), 0);
}

/**
 * A clock that moves while `running`: `performance.now()`, refreshed ten times a second. Each part that shows a running time keeps its own,
 * so only that part re-renders.
 *
 * @example
 * ```ts
 * const now = useClock(view.asking);
 * ```
 */
export function useClock(running: boolean): number {
	// State
	const [now, setNow] = useState<number>(0);

	// Effects
	useEffect(() => {
		if (!running) return;
		const id = window.setInterval((): void => setNow(performance.now()), CLOCK_MS);
		return (): void => window.clearInterval(id);
	}, [running]);

	return now;
}

/**
 * How each source answers a search: one lane per source (the usual time before a search, the answer during and after it, a test when one
 * ran later), with the figures and sentences the card says about them.
 *
 * Why Test runs the health check: it is one light request to that source, and the answer lands in the same history the lanes read before a search.
 * Trap: a test older than the current search is ignored, so the lanes never mix a test with the answers of a later search.
 *
 * @example
 * ```ts
 * const view = useSourceAnswers({ sources, health, answers, startedAt, items });
 * ```
 */
export default function useSourceAnswers({ sources, health, answers, startedAt, items }: SourceAnswersInput): SourceAnswersView {
	// State
	const [tests, setTests] = useState<Record<string, Test>>({});

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const queryClient = useQueryClient();

	// Constants
	const searched = answers.length > 0;
	const searching = answers.some((answer) => answer.state === "asking" || answer.state === "waiting");

	// Memoized Constants
	const lanes = useMemo<Array<AnswerLaneData>>(() => {
		const byId = new Map(sources.map((source) => [source.id, source]));
		const usual = new Map(health.map((snapshot) => [snapshot.id, snapshot.medianMs ?? null]));
		const base: Array<AnswerLaneData> = searched
			? answers.map((answer) => ({
					id: answer.id,
					name: byId.get(answer.id)?.name ?? answer.id,
					kind: byId.get(answer.id)?.type ?? null,
					health: byId.get(answer.id)?.health ?? null,
					ink: INK[answer.state],
					ms: answer.ms,
					startedAt,
					rows: rowsFrom(items, answer.id),
					timeout: answer.state === "timeout",
					tested: false,
					turn: answer.state === "waiting" || answer.state === "skipped" ? answer.state : null,
				}))
			: sources
					.filter((source) => source.enabled)
					.map((source) => {
						const ms = usual.get(source.id) ?? null;
						return {
							id: source.id,
							name: source.name,
							kind: source.type,
							health: source.health,
							ink: ms === null ? "none" : "usual",
							ms,
							startedAt: null,
							rows: 0,
							timeout: false,
							tested: false,
							turn: null,
						};
					});
		return base.map((lane) => {
			const test = tests[lane.id];
			if (test === undefined || test.startedAt <= (startedAt ?? Number.NEGATIVE_INFINITY)) return lane;
			return { ...lane, ink: test.state, ms: test.ms, startedAt: test.startedAt, timeout: false, tested: true, turn: null };
		});
	}, [answers, health, items, searched, sources, startedAt, tests]);

	// Constants
	const asking = lanes.some((lane) => lane.ink === "asking");
	const answered = lanes.filter((lane) => lane.ink === "answered");
	const failed = lanes.filter((lane) => lane.ink === "failed");
	const usual = lanes.filter((lane) => lane.ink === "usual");
	// In order, the sources the line never reached are not counted as asked.
	const asked = lanes.filter((lane) => lane.turn !== "skipped");
	const skipped = lanes.length - asked.length;
	const found = lanes.reduce((sum, lane) => sum + lane.rows, 0);
	const shown = new Set(lanes.map((lane) => lane.id));
	const checks = health.filter((snapshot) => shown.has(snapshot.id));
	const checkCount = checks.reduce((sum, snapshot) => sum + (snapshot.checkCount ?? 0), 0);
	const checkOk = checks.reduce((sum, snapshot) => sum + ((snapshot.checkCount ?? 0) * (snapshot.answeredPct ?? 0)) / 100, 0);
	const answeredPct = checkCount === 0 ? null : Math.round((checkOk / checkCount) * 100);

	// Functions
	async function runTest(ids: ReadonlyArray<string>): Promise<void> {
		const begun = performance.now();
		const pending: Test = { state: "asking", startedAt: begun, ms: null };
		setTests((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, pending])) }));
		const took = (): number => Math.round(performance.now() - begun);
		let results: Record<string, Test>;
		try {
			const byId = new Map((await sourcesCheck(ids)).map((check) => [check.id, check]));
			results = Object.fromEntries(
				ids.map((id) => {
					const check = byId.get(id);
					return [id, { state: check?.ok === true ? "answered" : "failed", startedAt: begun, ms: check?.latencyMs ?? took() } satisfies Test];
				}),
			);
		} catch {
			results = Object.fromEntries(ids.map((id) => [id, { state: "failed", startedAt: begun, ms: took() } satisfies Test]));
		}
		setTests((prev) => ({ ...prev, ...results }));
		void queryClient.invalidateQueries({ queryKey: SOURCES_KEYS.health });
	}

	function figure(now: number): { ms: number | null; label: string } {
		if (!searched) return { ms: usual.length > 0 ? longestMs(usual) : null, label: t("search.stats.usual") };
		if (searching) return { ms: startedAt !== null && now > startedAt ? now - startedAt : 0, label: t("search.stats.asking") };
		if (answered.length === 0) return { ms: null, label: t("search.stats.noAnswer") };
		return { ms: longestMs(answered), label: t("search.stats.last") };
	}

	function reading(lane: AnswerLaneData): string {
		switch (lane.ink) {
			case "asking":
				return t(lane.tested ? "search.answers.testing" : "search.answers.asking");
			case "answered":
				return lane.tested
					? t("search.answers.tested", { s: secondsValue(lane.ms ?? 0) })
					: t("search.answers.answered", { s: secondsValue(lane.ms ?? 0), rows: lane.rows });
			case "failed":
				return lane.timeout && lane.ms !== null ? t("search.answers.timeout", { s: secondsValue(lane.ms) }) : t("search.answers.failed");
			case "usual":
				if (lane.health === "failing") return t("search.answers.usualFailing");
				return t(lane.health === "slow" ? "search.answers.usualSlow" : "search.answers.usual", { s: secondsValue(lane.ms ?? 0) });
			case "none":
				if (lane.turn === "waiting") return t("search.answers.waiting");
				return t(lane.turn === "skipped" ? "search.answers.skipped" : "search.answers.unknown");
		}
	}

	function summary(): string {
		if (!searched) return answeredPct === null ? t("search.answers.sum.idleUnknown") : t("search.answers.sum.idleChecks", { count: checkCount });
		if (searching) return t("search.answers.sum.asking", { answered: answered.length, total: asked.length });
		if (answered.length === 0) return t("search.answers.sum.doneNone");
		const part =
			failed.length === 0
				? t("search.answers.sum.doneAll", { total: asked.length, name: asked[0]?.name ?? "" })
				: t("search.answers.sum.donePart", {
						answered: answered.length,
						total: asked.length,
						names: intl.formatList(
							failed.map((lane) => lane.name),
							{ type: "conjunction" },
						),
					});
		const head = skipped > 0 ? `${part} ${t("search.answers.sum.skipped", { count: skipped })}` : part;
		return found > items.length ? `${head} ${t("search.answers.fold", { found, rows: items.length })}` : head;
	}

	return {
		lanes,
		searched,
		searching,
		asking,
		answeredCount: answered.length,
		answeredPct,
		test: (ids): void => void runTest(ids),
		figure,
		reading,
		summary,
	};
}
