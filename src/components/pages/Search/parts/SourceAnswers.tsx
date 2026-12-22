import { laneScaleMs, secondsValue, type LaneInk } from "../utils/answerLine.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { sourcesCheck } from "@/api/Sources/index.ts";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";
import { sourceMonogram } from "../utils/index.ts";
import AnswerLane from "./AnswerLane.tsx";
import Fold from "./Fold.tsx";

import type { SearchHit, SourceAnswer } from "@/api/Search/index.ts";
import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

type SourceAnswersProps = {
	/** The mode's sources, in the user's order. */
	sources: ReadonlyArray<Source>;
	/** Past checks, for the lanes before the first search. */
	health: ReadonlyArray<SourceHealthSnapshot>;
	answers: ReadonlyArray<SourceAnswer>;
	startedAt: number | null;
	items: ReadonlyArray<SearchHit>;
	/** Results are showing: the large figure folds into the header line, and the summary (the hero's live line says it) folds away. */
	compact: boolean;
};

type Lane = {
	id: string;
	name: string;
	ink: LaneInk;
	ms: number | null;
	/** When its search or test started. */
	startedAt: number | null;
	rows: number;
	timeout: boolean;
	/** The reading comes from a test, not from the search. */
	tested: boolean;
};

/** One test of one source: running, or how it went. */
type Test = { state: "asking" | "answered" | "failed"; startedAt: number; ms: number | null };

/** More lanes than this and the card outgrows the hero. The rest are counted in one line. */
const MAX_LANES = 6;

/** How often the clock moves while sources are out. One decimal changes ten times a second. */
const CLOCK_MS = 100;

const INK: Record<SourceAnswer["state"], LaneInk> = { asking: "asking", answered: "answered", failed: "failed", timeout: "failed" };

/** Rows in the results that this source found, its own or folded in from another source. */
function rowsFrom(items: ReadonlyArray<SearchHit>, id: string): number {
	return items.reduce((sum, hit) => sum + (hit.sourceId === id || hit.alsoOn.includes(id) ? 1 : 0), 0);
}

function longest(lanes: ReadonlyArray<Lane>): number {
	return lanes.reduce((most, lane) => Math.max(most, lane.ms ?? 0), 0);
}

/**
 * How each source answers. One large figure says it (the usual wait, a clock while sources are out, then the time of the last answer) and the
 * lanes of dithered ink under it show it, one per source on a shared time scale. Each lane can test its source on its own.
 *
 * Why it is here: the hero says Enten asks every source at once and folds the duplicates. This is that, happening.
 * Why Test runs the health check: it is one light request to that source, and the answer lands in the same history the lanes read before a search.
 * Trap: a test older than the current search is ignored, so the lanes never mix a test with the answers of a later search.
 *
 * @example
 * ```tsx
 * <SourceAnswers sources={sources} health={health} answers={search.answers} startedAt={search.startedAt} items={search.items} compact={false} />
 * ```
 */
export default function SourceAnswers({ sources, health, answers, startedAt, items, compact }: SourceAnswersProps): ReactNode {
	// State
	/** The clock while anything is still out. */
	const [now, setNow] = useState<number>(0);
	const [tests, setTests] = useState<Record<string, Test>>({});

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const queryClient = useQueryClient();

	// Constants
	const searched = answers.length > 0;
	const searching = answers.some((answer) => answer.state === "asking");

	// Memoized Constants
	const lanes = useMemo<Array<Lane>>(() => {
		const names = new Map(sources.map((source) => [source.id, source.name]));
		const usual = new Map(health.map((snapshot) => [snapshot.id, snapshot.medianMs ?? null]));
		const base: Array<Lane> = searched
			? answers.map((answer) => ({
					id: answer.id,
					name: names.get(answer.id) ?? answer.id,
					ink: INK[answer.state],
					ms: answer.ms,
					startedAt,
					rows: rowsFrom(items, answer.id),
					timeout: answer.state === "timeout",
					tested: false,
				}))
			: sources
					.filter((source) => source.enabled)
					.map((source) => {
						const ms = usual.get(source.id) ?? null;
						return { id: source.id, name: source.name, ink: ms === null ? "none" : "usual", ms, startedAt: null, rows: 0, timeout: false, tested: false };
					});
		return base.map((lane) => {
			const test = tests[lane.id];
			if (test === undefined || test.startedAt <= (startedAt ?? Number.NEGATIVE_INFINITY)) return lane;
			return { ...lane, ink: test.state, ms: test.ms, startedAt: test.startedAt, timeout: false, tested: true };
		});
	}, [answers, health, items, searched, sources, startedAt, tests]);

	// Constants
	const asking = lanes.some((lane) => lane.ink === "asking");

	// Effects
	useEffect(() => {
		if (!asking) return;
		const id = window.setInterval((): void => setNow(performance.now()), CLOCK_MS);
		return (): void => window.clearInterval(id);
	}, [asking]);

	if (lanes.length === 0) return null;

	// Constants
	const runningMs = lanes.reduce(
		(most, lane) => (lane.ink === "asking" && lane.startedAt !== null && now > lane.startedAt ? Math.max(most, now - lane.startedAt) : most),
		0,
	);
	const scaleMs = laneScaleMs(Math.max(longest(lanes), runningMs, 600));
	const answered = lanes.filter((lane) => lane.ink === "answered");
	const failed = lanes.filter((lane) => lane.ink === "failed");
	const usual = lanes.filter((lane) => lane.ink === "usual");
	const found = lanes.reduce((sum, lane) => sum + lane.rows, 0);

	// Functions
	/** Asks these sources at once, one light request each, and draws each answer on its lane as it lands. */
	async function test(ids: ReadonlyArray<string>): Promise<void> {
		const begun = performance.now();
		const asking: Test = { state: "asking", startedAt: begun, ms: null };
		setTests((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, asking])) }));
		const took = (): number => Math.round(performance.now() - begun);
		let results: Record<string, Test>;
		try {
			const checks = await sourcesCheck(ids);
			const byId = new Map(checks.map((check) => [check.id, check]));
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
		void queryClient.invalidateQueries({ queryKey: ["sources-health"] });
	}

	/** The large figure in milliseconds (`null` = nothing to show) and what it measures. */
	function figure(): { ms: number | null; caption: string } {
		if (!searched) return { ms: usual.length > 0 ? longest(usual) : null, caption: t("search.answers.figure.usual") };
		if (searching)
			return { ms: startedAt !== null && now > startedAt ? now - startedAt : 0, caption: t("search.answers.figure.asking", { total: lanes.length }) };
		if (answered.length === 0) return { ms: null, caption: t("search.answers.figure.noAnswer") };
		return { ms: longest(answered), caption: t("search.answers.figure.done") };
	}

	function reading(lane: Lane): string {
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
				return t("search.answers.usual", { s: secondsValue(lane.ms ?? 0) });
			case "none":
				return t("search.answers.unknown");
		}
	}

	function summary(): string {
		if (!searched) {
			const shown = new Set(lanes.map((lane) => lane.id));
			const checks = health.filter((snapshot) => shown.has(snapshot.id));
			const count = checks.reduce((sum, snapshot) => sum + (snapshot.checkCount ?? 0), 0);
			if (count === 0) return t("search.answers.sum.idleUnknown");
			const ok = checks.reduce((sum, snapshot) => sum + ((snapshot.checkCount ?? 0) * (snapshot.answeredPct ?? 0)) / 100, 0);
			return t("search.answers.sum.idleChecks", { pct: Math.round((ok / count) * 100), count });
		}
		if (searching) return t("search.answers.sum.asking", { answered: answered.length, total: lanes.length });
		if (answered.length === 0) return t("search.answers.sum.doneNone");
		const head =
			failed.length === 0
				? t("search.answers.sum.doneAll", { total: lanes.length, name: lanes[0]?.name ?? "" })
				: t("search.answers.sum.donePart", {
						answered: answered.length,
						total: lanes.length,
						names: intl.formatList(
							failed.map((lane) => lane.name),
							{ type: "conjunction" },
						),
					});
		return found > items.length ? `${head} ${t("search.answers.fold", { found, rows: items.length })}` : head;
	}

	// Constants
	const big = figure();
	const seconds = big.ms === null ? null : intl.formatNumber(secondsValue(big.ms));
	const shownLanes = lanes.slice(0, MAX_LANES);
	const canTest = !searching && !asking;

	return (
		<figure
			className={cn(
				"m-0 flex w-full flex-col rounded-[22px] border border-border/50 bg-card/75 p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_16px_40px_-28px_rgb(0_0_0/0.45)] dark:bg-card/65",
			)}
		>
			<figcaption className="flex min-h-7 items-center justify-between gap-3">
				<span className="text-[13px] font-medium text-foreground/80">{t("search.answers.title")}</span>
				{compact ? (
					<span className="text-[13px] text-muted-foreground tabular-nums">
						<b className="font-semibold text-foreground">{seconds === null ? "—" : t("search.answers.scale", { s: secondsValue(big.ms ?? 0) })}</b>{" "}
						{big.caption}
					</span>
				) : (
					shownLanes.length > 1 && (
						<button
							type="button"
							aria-disabled={!canTest}
							onClick={(): void => {
								if (canTest) void test(shownLanes.map((lane) => lane.id));
							}}
							className={cn(
								"inline-flex h-7 items-center gap-1.5 rounded-full bg-foreground/8 px-3 text-[12.5px] font-medium transition-colors",
								canTest ? "text-foreground hover:bg-foreground/15" : "cursor-default text-muted-foreground",
							)}
						>
							<ArrowsClockwiseIcon aria-hidden weight="bold" className={cn("size-3.5", !canTest && "motion-safe:animate-spin")} />
							{t(canTest ? "search.answers.testAll" : "search.answers.testing")}
						</button>
					)
				)}
			</figcaption>
			<Fold open={!compact}>
				<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-3">
					<p className="font-heading text-[46px] leading-none font-bold text-foreground tabular-nums">
						{seconds === null ? (
							"—"
						) : (
							<>
								{seconds}
								<span className="ml-1 text-[22px] font-semibold text-muted-foreground">s</span>
							</>
						)}
					</p>
					<p className="text-[13.5px] text-muted-foreground">{big.caption}</p>
				</div>
			</Fold>
			{/* Same gaps in both states: only the folds move. */}
			<ul className="m-0 flex list-none flex-col gap-4 p-0 pt-4">
				{shownLanes.map((lane) => (
					<AnswerLane
						key={lane.id}
						name={lane.name}
						monogram={sourceMonogram(lane.name)}
						ink={lane.ink}
						ms={lane.ms}
						startedAt={lane.startedAt}
						scaleMs={scaleMs}
						live={asking}
						value={reading(lane)}
						onTest={searching || compact ? undefined : (): void => void test([lane.id])}
					/>
				))}
			</ul>
			<div aria-hidden className="flex justify-between pt-1.5 text-[11.5px] text-muted-foreground tabular-nums">
				<span>{t("search.answers.scale", { s: 0 })}</span>
				<span>{t("search.answers.scale", { s: scaleMs / 1000 })}</span>
			</div>
			{lanes.length > MAX_LANES && <p className="pt-1 text-[12.5px] text-muted-foreground">{t("search.answers.more", { count: lanes.length - MAX_LANES })}</p>}
			{/* Searching, the hero's live line says this; the bar keeps only the lanes. */}
			<Fold open={!compact}>
				<div className="pt-4">
					<p className="border-t border-border/60 pt-4 text-[13.5px] leading-relaxed text-foreground/85">{summary()}</p>
				</div>
			</Fold>
		</figure>
	);
}
