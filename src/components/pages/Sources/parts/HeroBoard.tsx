import { addsNothing, latencyText, sourceTone, type SourceTone } from "../utils/index.ts";
import { checkRounds, roundLane } from "../utils/checkRounds.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, type ReactNode } from "react";
import LaneChart from "./LaneChart.tsx";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

type HeroBoardProps = {
	sources: ReadonlyArray<Source>;
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
	checkingIds: ReadonlyArray<string>;
	onOpenSource: (id: string) => void;
};

/** A source's square in *Every source*: switched on and never checked has its own, an outline. */
type Bead = SourceTone | "unchecked";

/** Squares print in this order, so the colours read as one bar: trouble first, resting last. */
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

/** Height of the round lane in dither cells of 2px. */
const ROWS = 20;

function median(values: ReadonlyArray<number>): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? (sorted[mid] ?? null) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/** A figure in the board's head, printed like the Downloads hero's speeds. */
function Figure({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className="min-w-0">
			<dt className="text-[14px] font-medium text-foreground/80">{label}</dt>
			<dd className="m-0 mt-1 flex h-8 items-baseline gap-1">{children}</dd>
		</div>
	);
}

/** One line of *standouts*: what, then the source (opens its sheet) and its figure. */
function Standout({ label, name, value, tone, onOpen }: { label: string; name: string; value: string; tone?: "warn"; onOpen: () => void }): ReactNode {
	return (
		<div className="flex min-w-0 items-baseline gap-3 py-1.5">
			<dt className="w-40 shrink-0 text-[14px] text-foreground/75 @max-[26rem]:w-28">{label}</dt>
			<dd className="m-0 min-w-0 flex-1 truncate text-[14px]">
				<button type="button" onClick={onOpen} className="rounded-sm font-semibold text-foreground underline-offset-4 hover:underline">
					{name}
				</button>
				<span className={cn("ms-2 tabular-nums", tone === "warn" ? "text-amber-800 dark:text-amber-400" : "text-foreground/75")}>{value}</span>
			</dd>
		</div>
	);
}

/**
 * The hero's health board, the same size with 3 sources or 30: three figures; one ribbon of every check round (all the switched-on
 * sources, checked together by *Check all* or the schedule); a square per source, coloured by how it stands, trouble first; and the
 * sources that stand out (fastest, found the most of your downloads, adds nothing new). Every source on it opens its sheet.
 *
 * Why no lane per source: twenty lanes push the page down and say less than one. The list below has a lane on every row.
 * Trap: nothing here contacts a source; it reads the stored checks and counts (F83).
 *
 * @example
 * ```tsx
 * <HeroBoard sources={sources} healthById={checks.healthById} checkingIds={checks.checkingIds} onOpenSource={setSheetId} />
 * ```
 */
export default function HeroBoard({ sources, healthById, checkingIds, onOpenSource }: HeroBoardProps): ReactNode {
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
		return count > 0 ? [t(BEAD_COUNT_KEY[bead], { count })] : [];
	});
	const fastest = enabled
		.filter((row) => row.tone !== "failing" && typeof row.health?.medianMs === "number")
		.sort((a, b) => (a.health?.medianMs ?? 0) - (b.health?.medianMs ?? 0))[0];
	const mostFound = [...rows].filter((row) => row.source.foundCount > 0).sort((a, b) => b.source.foundCount - a.source.foundCount)[0];
	const idle = rows.filter((row) => addsNothing(row.source)).sort((a, b) => b.source.searchesCompared - a.source.searchesCompared);
	const firstIdle = idle[0];

	// Functions
	function beadState(row: (typeof rows)[number]): string {
		if (checkingIds.includes(row.source.id)) return t("sources.lanes.reading.checking");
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
		<figure className="@container m-0 min-w-0" aria-label={t("sources.board.label")}>
			<dl className="mb-4 grid grid-cols-[auto_auto_auto] justify-start gap-x-10 @max-[30rem]:gap-x-6">
				<Figure label={t("sources.lanes.answering")}>
					<span className="font-heading text-[30px] leading-none font-bold tabular-nums">{checked === 0 ? "—" : answering}</span>
					<span className="text-[16px] text-foreground/80 tabular-nums">/ {enabled.length}</span>
				</Figure>
				<Figure label={t("sources.lanes.typical")}>
					{typical === null ? (
						<span className="font-heading text-[22px] leading-none font-bold">—</span>
					) : (
						<>
							<span className="font-heading text-[22px] leading-none font-bold tabular-nums">
								{typical < 1000 ? typical : intl.formatNumber(Math.round(typical / 100) / 10)}
							</span>
							<span className="text-[14px] text-foreground/80">{typical < 1000 ? "ms" : "s"}</span>
						</>
					)}
				</Figure>
				<Figure label={t("sources.lanes.answered")}>
					{checked === 0 ? (
						<span className="font-heading text-[22px] leading-none font-bold">—</span>
					) : (
						<>
							<span className="font-heading text-[22px] leading-none font-bold tabular-nums">{Math.round((answered * 100) / checked)}</span>
							<span className="text-[14px] text-foreground/80">%</span>
						</>
					)}
				</Figure>
			</dl>

			<div className="flex items-baseline justify-between gap-3 text-[14px]">
				<span className="font-medium text-foreground">{t("sources.board.all")}</span>
				<span className="text-foreground/75 tabular-nums">{t("sources.board.rounds", { count: rounds.length })}</span>
			</div>
			<LaneChart
				keyboard
				name={t("sources.board.all")}
				tone={enabled.length === 0 ? "off" : "ok"}
				slots={lane.slots}
				checks={lane.checks}
				checking={checkingIds.length > 0}
				rows={ROWS}
				describe={describeRound}
				className="mt-1.5"
			/>
			<div className="mt-2 flex items-center justify-between gap-3 text-[13px] whitespace-nowrap text-foreground/80">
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

			<div className="mt-5">
				<div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[14px]">
					<span className="font-medium text-foreground">{t("sources.board.every")}</span>
					<span className="text-foreground/75 tabular-nums">{counts.join(" · ")}</span>
				</div>
				<ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
					{beads.map((row) => (
						<li key={row.source.id}>
							<button
								type="button"
								onClick={(): void => onOpenSource(row.source.id)}
								title={`${row.source.name} · ${beadState(row)}`}
								aria-label={t("sources.lanes.row", { name: row.source.name, reading: beadState(row) })}
								className={cn(
									"block size-4 rounded-[4px] outline-offset-2 transition-transform hover:scale-125",
									BEAD_CLASS[row.bead],
									checkingIds.includes(row.source.id) && "motion-safe:animate-pulse",
								)}
							/>
						</li>
					))}
				</ul>
			</div>

			{(fastest || mostFound || firstIdle) && (
				<dl className="m-0 mt-4 border-t border-border/60 pt-2">
					{fastest && typeof fastest.health?.medianMs === "number" && (
						<Standout
							label={t("sources.board.fastest")}
							name={fastest.source.name}
							value={latencyText(fastest.health.medianMs, t)}
							onOpen={(): void => onOpenSource(fastest.source.id)}
						/>
					)}
					{mostFound && (
						<Standout
							label={t("sources.board.mostFound")}
							name={mostFound.source.name}
							value={t("sources.board.foundValue", { count: mostFound.source.foundCount })}
							onOpen={(): void => onOpenSource(mostFound.source.id)}
						/>
					)}
					{firstIdle && (
						<Standout
							tone="warn"
							label={t("sources.board.addsNothing")}
							name={idle.length > 1 ? t("sources.board.andMore", { name: firstIdle.source.name, count: idle.length - 1 }) : firstIdle.source.name}
							value={t("sources.board.addsNothingValue", { count: firstIdle.source.searchesCompared })}
							onOpen={(): void => onOpenSource(firstIdle.source.id)}
						/>
					)}
				</dl>
			)}
		</figure>
	);
}
