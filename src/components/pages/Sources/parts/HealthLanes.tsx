import { latencyText, sourceTone, type SourceTone } from "../utils/index.ts";
import { laneSlots, LANE_SLOTS } from "../utils/healthLane.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, type ReactNode } from "react";
import HealthLane, { LANE_GRID } from "./HealthLane.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { HealthCheck, Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

type HealthLanesProps = {
	/** In the user's order. */
	sources: ReadonlyArray<Source>;
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
	checkingIds: ReadonlyArray<string>;
	onOpenSource: (id: string) => void;
	onCheckSource: (id: string) => void;
};

/** More lanes than this and the rest are named as a count: the list under the hero shows them all. */
const MAX_LANES = 6;

/** The middle of a list of numbers, or `null` for none. */
function median(values: ReadonlyArray<number>): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? (sorted[mid] ?? null) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/** The stored check behind each slot, lined up from the newest end; `null` before the first and where the backend sent none. */
function slotChecks(slots: ReadonlyArray<number | null>, checks: ReadonlyArray<HealthCheck> | undefined): Array<HealthCheck | null> {
	const list = checks ?? [];
	return slots.map((slot, index) => (slot === null ? null : (list[list.length - (slots.length - index)] ?? null)));
}

/** A figure in the chart's head, printed like the Downloads hero's speeds. */
function Figure({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className="min-w-0">
			<dt className="text-[14px] font-medium text-foreground/80">{label}</dt>
			<dd className="m-0 mt-1 flex h-8 items-baseline gap-1">{children}</dd>
		</div>
	);
}

/**
 * The hero's chart: one lane per source with its last 24 checks in dithered ink, under three figures (how many answer now, how fast a
 * typical answer is, and how many of the recent checks got one). Every lane opens its source's sheet and can be checked again on its own.
 *
 * Why the checks and not a search: the page must not contact a source on opening (F83), so the chart only ever shows checks that were asked
 * for. A source that was never checked shows its dotted bed and says so.
 *
 * @example
 * ```tsx
 * <HealthLanes sources={sources} healthById={checks.healthById} checkingIds={checks.checkingIds} onOpenSource={setSheetId} onCheckSource={checkOne} />
 * ```
 */
export default function HealthLanes({ sources, healthById, checkingIds, onOpenSource, onCheckSource }: HealthLanesProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();

	// Memoized Constants
	const lanes = useMemo(
		() =>
			[...sources]
				.sort((a, b) => a.priority - b.priority)
				.map((source) => {
					const health = healthById[source.id];
					const tone: SourceTone = sourceTone(source);
					const checks = health?.checkCount ?? health?.history.filter((height) => height > 0).length ?? 0;
					const slots = laneSlots(health?.history, health?.checkCount);
					return { source, tone, health, checks, slots, slotChecks: slotChecks(slots, health?.checks) };
				}),
		[sources, healthById],
	);
	const enabled = lanes.filter((lane) => lane.tone !== "off");
	const answering = enabled.filter((lane) => lane.tone !== "failing").length;
	const typical = median(
		enabled.filter((lane) => lane.tone !== "failing" && lane.checks > 0).flatMap((lane) => (lane.health?.medianMs ? [lane.health.medianMs] : [])),
	);
	const checked = enabled.reduce((sum, lane) => sum + lane.checks, 0);
	const answered = enabled.reduce((sum, lane) => sum + Math.round(((lane.health?.answeredPct ?? 0) * lane.checks) / 100), 0);
	const shown = lanes.slice(0, MAX_LANES);
	const hidden = lanes.length - shown.length;

	// Functions
	/** How the lane reads now. While it is being checked the label says so; the row keeps its last reading beside the spinning button. */
	function reading(lane: (typeof lanes)[number], spoken: boolean): string {
		if (spoken && checkingIds.includes(lane.source.id)) return t("sources.lanes.reading.checking");
		if (lane.tone === "off") return t("sources.lanes.reading.resting");
		if (lane.checks === 0 && !spoken) return "—";
		if (lane.checks === 0) return t("sources.lanes.reading.unchecked");
		if (lane.tone === "failing") return t("sources.lanes.reading.failing");
		const ms = lane.health?.medianMs ?? lane.health?.lastLatencyMs;
		return ms === null || ms === undefined ? t("sources.lanes.reading.answered") : latencyText(ms, t);
	}

	if (lanes.length === 0) {
		return <p className="max-w-[44ch] text-[15px] leading-relaxed text-foreground/85">{t("sources.lanes.empty")}</p>;
	}

	return (
		<figure className="@container m-0 min-w-0" aria-label={t("sources.lanes.label", { count: LANE_SLOTS })}>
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

			<ul className="flex flex-col gap-0.5">
				{shown.map((lane) => {
					return (
						<HealthLane
							key={lane.source.id}
							name={lane.source.name}
							tone={lane.tone}
							slots={lane.slots}
							checks={lane.slotChecks}
							checking={checkingIds.includes(lane.source.id)}
							reading={reading(lane, false)}
							label={t("sources.lanes.row", { name: lane.source.name, reading: reading(lane, true) })}
							onOpen={(): void => onOpenSource(lane.source.id)}
							onCheck={(): void => onCheckSource(lane.source.id)}
						/>
					);
				})}
			</ul>

			<figcaption className={cn(LANE_GRID, "mt-3 grid text-[13px] whitespace-nowrap text-foreground/80")}>
				<span className="truncate">{hidden > 0 ? t("sources.lanes.more", { count: hidden }) : ""}</span>
				<span className="flex items-center justify-between gap-3">
					<span>{t("sources.lanes.ago", { count: LANE_SLOTS })}</span>
					<span className="flex items-center gap-3 @max-[28rem]:hidden">
						<span className="flex items-center gap-1.5">
							<span aria-hidden className="h-2 w-1.5 bg-primary" />
							{t("sources.lanes.faster")}
						</span>
						<span className="flex items-center gap-1.5">
							<span
								aria-hidden
								className="h-0.75 w-2.5 self-end bg-[repeating-linear-gradient(90deg,currentColor_0_2px,transparent_2px_4px)] text-red-600 dark:text-red-400"
							/>
							{t("sources.lanes.noAnswer")}
						</span>
					</span>
					<span>{t("sources.lanes.latest")}</span>
				</span>
				<span />
				<span />
			</figcaption>
		</figure>
	);
}
