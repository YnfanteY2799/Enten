import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { laneScaleMs, secondsValue, type LaneInk } from "../utils/answerLine.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { sourcesCheck } from "@/api/Sources/index.ts";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";
import { sourceMonogram } from "../utils/index.ts";
import AnswerLane from "./AnswerLane.tsx";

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
	/** Results are showing: the large figure folds into the header line. */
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
	const reduced = Boolean(useReducedMotion());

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
	async function test(id: string): Promise<void> {
		const begun = performance.now();
		setTests((prev) => ({ ...prev, [id]: { state: "asking", startedAt: begun, ms: null } }));
		let result: Test;
		try {
			const [check] = await sourcesCheck([id]);
			const ms = check?.latencyMs ?? Math.round(performance.now() - begun);
			result = { state: check?.ok === true ? "answered" : "failed", startedAt: begun, ms };
		} catch {
			result = { state: "failed", startedAt: begun, ms: Math.round(performance.now() - begun) };
		}
		setTests((prev) => ({ ...prev, [id]: result }));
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

	return (
		<figure
			className={cn(
				"m-0 flex w-full flex-col gap-5 rounded-[24px] border border-border/60 bg-card/80 p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_16px_40px_-24px_rgb(0_0_0/0.4)] dark:bg-card/70",
			)}
		>
			<figcaption className="flex items-baseline justify-between gap-3">
				<span className="text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">{t("search.answers.title")}</span>
				{compact && (
					<span className="text-[13px] text-muted-foreground tabular-nums">
						<b className="font-semibold text-foreground">{seconds === null ? "—" : t("search.answers.scale", { s: secondsValue(big.ms ?? 0) })}</b>{" "}
						{big.caption}
					</span>
				)}
			</figcaption>
			<AnimatePresence initial={false}>
				{!compact && (
					<m.div
						key="figure"
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: "auto", opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={reduced ? { duration: 0 } : { duration: 0.4, ease: MOTION_EASE_SMOOTH }}
						className="-mt-1 overflow-clip"
					>
						<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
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
					</m.div>
				)}
			</AnimatePresence>
			<ul className="m-0 flex list-none flex-col gap-4 p-0">
				{lanes.slice(0, MAX_LANES).map((lane) => (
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
						onTest={searching ? undefined : (): void => void test(lane.id)}
					/>
				))}
			</ul>
			<div aria-hidden className="-mt-3 flex justify-between text-[11.5px] text-muted-foreground tabular-nums">
				<span>{t("search.answers.scale", { s: 0 })}</span>
				<span>{t("search.answers.scale", { s: scaleMs / 1000 })}</span>
			</div>
			{lanes.length > MAX_LANES && <p className="-mt-3 text-[12.5px] text-muted-foreground">{t("search.answers.more", { count: lanes.length - MAX_LANES })}</p>}
			<p role="status" className="border-t border-border/60 pt-4 text-[13.5px] leading-relaxed text-foreground/85">
				{summary()}
			</p>
		</figure>
	);
}
