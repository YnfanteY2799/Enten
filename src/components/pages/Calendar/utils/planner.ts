import { seasonAt, timeOf, weekIn, type SeasonSpan } from "@/components/pages/Home/utils/season.ts";

import type { AnimeSeason, SeasonSeries } from "@/api/Search/index.ts";
import type { SeasonChoice } from "@/api/Rules/index.ts";

/** Until this week a season is still the one to plan: most of it has only begun. */
const STILL_NEW = 3;

/** How many seasons from now the one to plan is. */
export const planStep = (now: number): 0 | 1 => (weekIn(seasonAt(now), now) <= STILL_NEW ? 0 : 1);

export const planSpan = (now: number): SeasonSpan => seasonAt(now, planStep(now));

/** The day the first of its series begins. `null` when that is over, or when nobody has said a day. */
export function startOf(series: ReadonlyArray<SeasonSeries>, { start }: SeasonSpan, now: number): number | null {
	const days = series.flatMap(({ starts }) => (starts?.day ? [timeOf(starts) ?? 0] : [])).filter((at) => at >= start);
	const first = Math.min(...days);
	return Number.isFinite(first) && first > now ? first : null;
}

/** An episode, in minutes, and how many a season has while nobody has said it. */
const EPISODE = 24;
const USUAL = 12;

export const hoursOf = (series: ReadonlyArray<SeasonSeries>): number =>
	Math.round((series.reduce((sum, { episodes }) => sum + (episodes ?? USUAL), 0) * EPISODE) / 60);

export type PlannerShown = "all" | SeasonChoice | "open";

export const PLANNER_SHOWN: ReadonlyArray<PlannerShown> = ["all", "keep", "maybe", "skip", "open"];

export type SeasonName = { season: AnimeSeason; year: number };
