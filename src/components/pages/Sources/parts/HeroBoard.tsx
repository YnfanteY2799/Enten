import { latencyText, sourceTone, type SourceTone } from "../utils/index.ts";
import { checkRounds, roundLane } from "../utils/checkRounds.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, type ReactNode } from "react";
import HeroStandouts from "./HeroStandouts.tsx";
import LaneChart from "./LaneChart.tsx";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { Standout } from "../utils/standouts.ts";

type HeroBoardProps = {
	sources: ReadonlyArray<Source>;
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
	checkingIds: ReadonlyArray<string>;
	/** Printed at its foot; empty while the left side of the hero shows them. */
	standouts: ReadonlyArray<Standout>;
	onOpenSource: (id: string) => void;
};

/** A source's segment in the board's bar: switched on and never checked has its own, an outline. */
type Bead = SourceTone | "unchecked";

/** Segments print in this order, so the colours read as one bar: trouble first, resting last. */
const BEAD_ORDER: ReadonlyArray<Bead> = ["failing", "slow", "ok", "unchecked", "off"];

const BEAD_CLASS: Record<Bead, string> = {
	failing: "bg-red-500",
	slow: "bg-amber-500",
	ok: "bg-emerald-600 dark:bg-emerald-500",
	unchecked: "ring-1 ring-inset ring-foreground/40",
	off: "bg-foreground/20",
};

const BEAD_COUNT_KEY: Record<Bead, string> = {
	failing: "sources.board.count.failing",
	slow: "sources.board.count.slow",
	ok: "sources.board.count.ok",
	unchecked: "sources.board.count.unchecked",
	off: "sources.board.count.resting",
};

/** Height of the round lane in dither cells of 2px. One with nothing in it yet stays low. */
const ROWS = { low: 22, tall: 62 } as const;

function median(values: ReadonlyArray<number>): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? (sorted[mid] ?? null) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/**
 * A figure in the board's head, printed like the Downloads hero's speeds. The labels share a top line and the numbers sit on one floor,
 * whatever their size, so the lead figure can be the largest without the row stepping.
 */
function Figure({ label, className, children }: { label: string; className?: string; children: ReactNode }): ReactNode {
	return (
		<div className={cn("min-w-0", className)}>
			<dt title={label} className="truncate text-[13px] font-medium text-foreground/75">
				{label}
			</dt>
			<dd className="m-0 mt-1.5 flex h-10 items-end">
				<span className="flex items-baseline gap-1">{children}</span>
			</dd>
		</div>
	);
}

/**
 * The hero's health board, a panel the same size with 3 sources or 30: three figures, the first over a bar of one segment per source
 * (coloured by how it stands, trouble first); one ribbon of every check round (all the switched-on sources, checked together by *Check all*
 * or the schedule); and at its foot, when the left side has no room for them, the sources that stand out. Every source on it opens its sheet.
 *
 * Why no lane per source: twenty lanes push the page down and say less than one. The list below has a lane on every row.
 * Trap: nothing here contacts a source; it reads the stored checks and counts (F83).
 *
 * @example
 * ```tsx
 * <HeroBoard sources={sources} healthById={checks.healthById} checkingIds={checks.checkingIds} standouts={[]} onOpenSource={setSheetId} />
 * ```
 */
export default function HeroBoard({ sources, healthById, checkingIds, standouts, onOpenSource }: HeroBoardProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();

	// Memoized Constants
	const rounds = useMemo(() => checkRounds(sources, healthById), [sources, healthById]);
	const lane = useMemo(() => roundLane(rounds), [rounds]);
	const rows = useMemo(
		() =>
			sources.map((source) => {
				const health = healthById[source.id];
				const checks = health?.checkCount ?? health?.checks?.length ?? 0;
				const tone = sourceTone(source);
				const bead: Bead = tone !== "off" && checks === 0 ? "unchecked" : tone;
				return { source, health, checks, tone, bead };
			}),
		[sources, healthById],
	);

	// Constants
	const checkingSet = new Set(checkingIds);
	const enabled = rows.filter((row) => row.tone !== "off");
	const checked = enabled.reduce((sum, row) => sum + row.checks, 0);
	const answering = enabled.filter((row) => row.tone !== "failing").length;
	const answered = enabled.reduce((sum, row) => sum + Math.round(((row.health?.answeredPct ?? 0) * row.checks) / 100), 0);
	const typical = median(
		enabled.filter((row) => row.tone !== "failing" && row.checks > 0).flatMap((row) => (row.health?.medianMs ? [row.health.medianMs] : [])),
	);
	const beads = [...rows].sort((a, b) => BEAD_ORDER.indexOf(a.bead) - BEAD_ORDER.indexOf(b.bead) || a.source.priority - b.source.priority);
	const counts = BEAD_ORDER.flatMap((bead) => {
		const count = rows.filter((row) => row.bead === bead).length;
		return count > 0 ? [{ bead, text: t(BEAD_COUNT_KEY[bead], { count }) }] : [];
	});

	// Functions
	function beadState(row: (typeof rows)[number]): string {
		if (checkingSet.has(row.source.id)) return t("sources.lanes.reading.checking");
		if (row.bead === "off") return t("sources.lanes.reading.resting");
		if (row.bead === "unchecked") return t("sources.lanes.reading.unchecked");
		if (row.bead === "failing") return t("sources.lanes.reading.failing");
		const ms = row.health?.medianMs ?? row.health?.lastLatencyMs;
		return typeof ms === "number" ? latencyText(ms, t) : t("sources.lanes.reading.answered");
	}

	/** The round under the pointer, in words: how many answered and how fast. */
	function describeRound(slot: number): string | null {
		const round = rounds[slot - (lane.slots.length - rounds.length)];
		if (!round) return null;
		const values = { answered: round.answered, asked: round.asked };
		return round.medianMs === null ? t("sources.board.round", values) : t("sources.board.roundTypical", { ...values, time: latencyText(round.medianMs, t) });
	}

	if (rows.length === 0) {
		return <p className="max-w-[44ch] text-[15px] leading-relaxed text-foreground/85">{t("sources.board.empty")}</p>;
	}

	return (
		<figure
			className="@container m-0 min-w-0 overflow-hidden rounded-2xl bg-[color-mix(in_srgb,var(--ink-surface)_94%,transparent)] ring-1 ring-border/60"
			aria-label={t("sources.board.label")}
		>
			<div className="px-5 pt-5 pb-4 @max-[26rem]:px-4">
				<dl className="m-0 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-6 gap-y-3 @max-[24rem]:grid-cols-2 @max-[24rem]:gap-x-4">
					<Figure label={t("sources.lanes.answering")} className="@max-[24rem]:col-span-2">
						<span className="font-heading text-[38px] leading-none font-bold tabular-nums">{checked === 0 ? "—" : answering}</span>
						<span className="text-[17px] text-foreground/75 tabular-nums">/ {enabled.length}</span>
					</Figure>
					<Figure label={t("sources.lanes.typical")}>
						{typical === null ? (
							<span className="font-heading text-[24px] leading-none font-bold">—</span>
						) : (
							<>
								<span className="font-heading text-[24px] leading-none font-bold tabular-nums">
									{typical < 1000 ? typical : intl.formatNumber(Math.round(typical / 100) / 10)}
								</span>
								<span className="text-[14px] text-foreground/75">{typical < 1000 ? "ms" : "s"}</span>
							</>
						)}
					</Figure>
					<Figure label={t("sources.lanes.answered")}>
						{checked === 0 ? (
							<span className="font-heading text-[24px] leading-none font-bold">—</span>
						) : (
							<>
								<span className="font-heading text-[24px] leading-none font-bold tabular-nums">{Math.round((answered * 100) / checked)}</span>
								<span className="text-[14px] text-foreground/75">%</span>
							</>
						)}
					</Figure>
				</dl>

				{/* The figure's evidence: one segment per source, trouble first, so *3 / 4* is something you can see and click. */}
				<ul aria-label={t("sources.board.every")} className="m-0 mt-4 flex list-none flex-wrap gap-1 p-0">
					{beads.map((row) => (
						<li key={row.source.id} className="flex min-w-3 flex-1 basis-0">
							<button
								type="button"
								onClick={(): void => onOpenSource(row.source.id)}
								title={`${row.source.name} · ${beadState(row)}`}
								aria-label={t("sources.lanes.row", { name: row.source.name, reading: beadState(row) })}
								className={cn(
									"block h-3 w-full rounded-[3px] outline-offset-2 transition-[transform,filter] hover:scale-y-150 hover:brightness-110",
									BEAD_CLASS[row.bead],
									checkingSet.has(row.source.id) && "motion-safe:animate-pulse",
								)}
							/>
						</li>
					))}
				</ul>
				<ul className="m-0 mt-2.5 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[13px] text-foreground/80 tabular-nums">
					{counts.map(({ bead, text }) => (
						<li key={bead} className="flex items-center gap-1.5">
							<span aria-hidden className={cn("size-2 rounded-[2px]", BEAD_CLASS[bead])} />
							{text}
						</li>
					))}
				</ul>

				<div className="mt-5 flex items-baseline justify-between gap-3 text-[14px]">
					<span className="font-medium text-foreground">{t("sources.board.all")}</span>
					<span className="text-[13px] text-foreground/75 tabular-nums">{t("sources.board.rounds", { count: rounds.length })}</span>
				</div>
				<LaneChart
					keyboard
					name={t("sources.board.all")}
					tone={enabled.length === 0 ? "off" : "ok"}
					slots={lane.slots}
					checks={lane.checks}
					checking={checkingIds.length > 0}
					rows={rounds.length > 0 ? ROWS.tall : ROWS.low}
					describe={describeRound}
					className="mt-2"
				/>
				<div className="mt-2 flex items-center justify-between gap-3 text-[13px] whitespace-nowrap text-foreground/75">
					<span className="flex items-center gap-3 @max-[22rem]:hidden">
						<span className="flex items-center gap-1.5">
							{/* A small rise, drawn like the ribbon: taller is faster. */}
							<svg aria-hidden viewBox="0 0 12 8" className="h-2 w-3 text-primary">
								<path d="M0 8 L0 6 C3 6 4 1 7 1 C9 1 10 3 12 3 L12 8 Z" fill="currentColor" />
							</svg>
							{t("sources.lanes.faster")}
						</span>
						<span className="flex items-center gap-1.5">
							<span aria-hidden className="h-1.5 w-2 self-end rounded-t-[1px] bg-amber-600 dark:bg-amber-400" />
							{t("sources.lanes.slow")}
						</span>
						<span className="flex items-center gap-1.5">
							<span
								aria-hidden
								className="h-0.75 w-2.5 self-end bg-[repeating-linear-gradient(90deg,currentColor_0_2px,transparent_2px_4px)] text-red-600 dark:text-red-400"
							/>
							{t("sources.board.missed")}
						</span>
					</span>
					<span>{t("sources.lanes.latest")}</span>
				</div>
			</div>

			<HeroStandouts look="foot" standouts={standouts} onOpenSource={onOpenSource} />
		</figure>
	);
}
