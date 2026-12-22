import { laneScaleMs, secondsValue } from "../utils/answerLine.ts";
import { longestMs, useClock, type SourceAnswersView } from "../utils/useSourceAnswers.ts";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import AnswerLane, { LANE_GRID } from "./AnswerLane.tsx";
import { sourceMonogram } from "../utils/index.ts";

import type { ReactNode } from "react";

type SourceAnswersProps = {
	view: SourceAnswersView;
	/** Results are showing: the Test buttons go, the lanes stay and keep drawing the search. */
	compact: boolean;
};

/** More lanes than this and the band outgrows the hero. The rest are counted in one line. */
const MAX_LANES = 6;

/**
 * How each source answers, drawn on the hero's water like the Downloads river: one lane of dithered ink per source across the card, on a
 * shared time scale, with its name on the left and its reading on the right. Before a search the lanes show the usual wait; during one they
 * grow as each source is asked and stop where it answered.
 *
 * Why the full width: in a column beside the field the chart stood twice as tall as the field and left a hole under it. Across the card it
 * takes three thin lines and reads like a race.
 *
 * @example
 * ```tsx
 * <SourceAnswers view={useSourceAnswers({ sources, health, answers, startedAt, items })} compact={false} />
 * ```
 */
export default function SourceAnswers({ view, compact }: SourceAnswersProps): ReactNode {
	// Hooks
	const t = useT();
	const now = useClock(view.asking);

	if (view.lanes.length === 0) return null;

	// Constants
	const { lanes, searching, asking } = view;
	const runningMs = lanes.reduce(
		(most, lane) => (lane.ink === "asking" && lane.startedAt !== null && now > lane.startedAt ? Math.max(most, now - lane.startedAt) : most),
		0,
	);
	const scaleMs = laneScaleMs(Math.max(longestMs(lanes), runningMs, 600));
	const shownLanes = lanes.slice(0, MAX_LANES);
	const canTest = !searching && !asking;

	return (
		<figure className="m-0 flex flex-col">
			<figcaption className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-1">
				<p className={cn(SMALL_TEXT_WASH, "m-0 flex min-w-0 flex-wrap items-baseline gap-x-3 text-[13px]")}>
					<span className="font-medium text-foreground">{t("search.answers.title")}</span>
					<span className="text-foreground/75 tabular-nums">{view.summary()}</span>
				</p>
				{!compact && shownLanes.length > 1 && (
					<button
						type="button"
						aria-disabled={!canTest}
						onClick={(): void => {
							if (canTest) view.test(shownLanes.map((lane) => lane.id));
						}}
						className={cn(
							"inline-flex h-7 items-center gap-1.5 rounded-full bg-card/70 px-3 text-[12.5px] font-medium shadow-[0_1px_2px_rgb(0_0_0/0.05)] transition-colors",
							canTest ? "text-foreground hover:bg-card" : "cursor-default text-muted-foreground",
						)}
					>
						<ArrowsClockwiseIcon aria-hidden weight="bold" className={cn("size-3.5", !canTest && "motion-safe:animate-spin")} />
						{t(canTest ? "search.answers.testAll" : "search.answers.testing")}
					</button>
				)}
			</figcaption>
			<ul className="m-0 flex list-none flex-col gap-1.5 p-0 pt-2">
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
						value={view.reading(lane)}
						onTest={searching || compact ? undefined : (): void => view.test([lane.id])}
					/>
				))}
			</ul>
			<div aria-hidden className={cn(LANE_GRID, "pt-1 text-[11.5px] text-foreground/65 tabular-nums")}>
				<span className="max-md:hidden" />
				<span className="flex justify-between max-md:col-span-2">
					<span className={SMALL_TEXT_WASH}>{t("search.answers.scale", { s: 0 })}</span>
					<span className={SMALL_TEXT_WASH}>{t("search.answers.scale", { s: secondsValue(scaleMs) })}</span>
				</span>
			</div>
			{lanes.length > MAX_LANES && <p className="pt-1 text-[12.5px] text-muted-foreground">{t("search.answers.more", { count: lanes.length - MAX_LANES })}</p>}
		</figure>
	);
}
