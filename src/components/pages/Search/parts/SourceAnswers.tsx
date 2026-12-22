import { laneScaleMs, secondsValue } from "../utils/answerLine.ts";
import { longestMs, useClock, type SourceAnswersView } from "../utils/useSourceAnswers.ts";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { sourceMonogram } from "../utils/index.ts";
import AnswerLane from "./AnswerLane.tsx";
import AnswerStats from "./AnswerStats.tsx";

import type { ReactNode } from "react";

type SourceAnswersProps = { view: SourceAnswersView };

/** More lanes than this and the card outgrows the column. The rest are counted in one line. */
const MAX_LANES = 6;

/**
 * How each source answers, in the column beside the page above Plan to Watch: the wait and how many answer, then one lane of dithered ink
 * per source on a shared time scale, each with its own Test, and *Test all*. Before a search the lanes show the usual wait; during one they grow as each source is asked and
 * stop where it answered.
 *
 * Why beside the page and not in the hero: in the hero it made the column beside the field twice as tall as the field. In the side column it
 * stays in view in both states, and keeps drawing while the results come in.
 * Trap: Test waits while a search is out, so a test never mixes with the answers of the search running.
 *
 * @example
 * ```tsx
 * <SourceAnswers view={useSourceAnswers({ sources, health, answers, startedAt, items })} />
 * ```
 */
export default function SourceAnswers({ view }: SourceAnswersProps): ReactNode {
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
	/** A test is out, not a search: only then does the button spin. */
	const testing = lanes.some((lane) => lane.tested && lane.ink === "asking");

	return (
		<section
			aria-label={t("search.answers.title")}
			className="rounded-[22px] border border-border/50 bg-card/75 px-5 py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/65"
		>
			<div className="flex items-start justify-between gap-3">
				<h2 className="font-heading text-[22px] leading-tight font-semibold text-foreground">{t("search.answers.title")}</h2>
				{shownLanes.length > 1 && (
					<button
						type="button"
						aria-disabled={!canTest}
						onClick={(): void => {
							if (canTest) view.test(shownLanes.map((lane) => lane.id));
						}}
						className={cn(
							"mt-0.5 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-foreground/8 px-3 text-[12.5px] font-medium transition-colors",
							canTest ? "text-foreground hover:bg-foreground/15" : "cursor-default text-muted-foreground",
						)}
					>
						<ArrowsClockwiseIcon aria-hidden weight="bold" className={cn("size-3.5", testing && "motion-safe:animate-spin")} />
						{t(testing ? "search.answers.testing" : "search.answers.testAll")}
					</button>
				)}
			</div>
			<div className="pt-4">
				<AnswerStats view={view} />
			</div>
			<p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">{view.summary()}</p>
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
						value={view.reading(lane)}
						onTest={searching ? undefined : (): void => view.test([lane.id])}
					/>
				))}
			</ul>
			<div aria-hidden className="flex justify-between pt-1.5 text-[11.5px] text-muted-foreground tabular-nums">
				<span>{t("search.answers.scale", { s: 0 })}</span>
				<span>{t("search.answers.scale", { s: secondsValue(scaleMs) })}</span>
			</div>
			{lanes.length > MAX_LANES && <p className="pt-1 text-[12.5px] text-muted-foreground">{t("search.answers.more", { count: lanes.length - MAX_LANES })}</p>}
		</section>
	);
}
