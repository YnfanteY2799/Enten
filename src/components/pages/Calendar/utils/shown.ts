import { endOf, timeOf } from "@/components/pages/Home/utils/season.ts";

import type { CalendarItem, CalendarList, SeriesFound } from "@/api/Rules/index.ts";
import type { SeasonSeries, SeriesCard } from "@/api/Search/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import { weekStart } from "@/components/pages/Following/utils/agenda.ts";

export type CalendarView = "timeline" | "week" | "month" | "season";

export const VIEWS: ReadonlyArray<CalendarView> = ["timeline", "week", "month", "season"];

export type CalendarFormat = "any" | "tv" | "ona" | "movie";

/** As the trackers call them. What is none of these is only among *All*. */
const FORMATS: Record<Exclude<CalendarFormat, "any">, ReadonlyArray<string>> = { tv: ["TV", "TV_SHORT"], ona: ["ONA"], movie: ["MOVIE"] };

export const FORMAT_NAMES: ReadonlyArray<CalendarFormat> = ["any", "tv", "ona", "movie"];

export const isOfFormat = ({ format }: SeriesCard, wanted: CalendarFormat): boolean =>
	wanted === "any" || (format !== null && FORMATS[wanted].includes(format));

export const LISTS: ReadonlyArray<CalendarList> = ["mine", "plan", "all"];

/** "UTC−4", or "UTC+5:30" where the clock is not a whole number of hours away. */
export function offsetText(at: number): string {
	const minutes = -new Date(at).getTimezoneOffset();
	const size = Math.abs(minutes);
	const rest = size % 60;
	return `UTC${minutes < 0 ? "−" : "+"}${String(Math.floor(size / 60))}${rest > 0 ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

/** "E28/28" when it is known how many there are. */
export function outOf(tag: string | null, { series, next }: CalendarItem): string | null {
	return tag !== null && series.episodes && next.number !== null ? `${tag}/${String(series.episodes)}` : tag;
}

export const isFinale = ({ series: { episodes }, next }: CalendarItem): boolean => episodes !== null && next.number === episodes;

/** What the sources had, by series. */
export type Found = ReadonlyMap<number, ReadonlySet<number>>;

export const foundOf = (all: ReadonlyArray<SeriesFound>): Found => new Map(all.map(({ seriesId, numbers }) => [seriesId, new Set(numbers)]));

export const wasFound = ({ series: { seriesId }, next: { number } }: CalendarItem, found: Found): boolean =>
	seriesId !== null && number !== null && Boolean(found.get(seriesId)?.has(number));

/** Midnight of the first of the month, `months` after the one of `at`. */
export function monthStart(at: number, months = 0): number {
	const day = new Date(at);
	return new Date(day.getFullYear(), day.getMonth() + months, 1).getTime();
}

export const itemKey = ({ series: { seriesRef, seriesId }, next }: CalendarItem): string =>
	`${seriesRef ? `${seriesRef.provider}:${seriesRef.id}` : String(seriesId)} ${String(next.number)} ${String(next.at)}`;

/** A series of the season on its day. `at` has an hour only when the tracker said which. */
export type SeasonCard = { series: SeasonSeries; at: number | null; hour: boolean; end: number | null };
/** `day`: from Monday, 0 to 6. `null`: nobody has said the day yet. */
export type SeasonDay = { day: number | null; cards: Array<SeasonCard> };

/** The series of a season by the weekday they air on, the days without any left out. */
export function byWeekday(list: ReadonlyArray<SeasonSeries>): Array<SeasonDay> {
	const cards = list.map((series): SeasonCard => {
		const { nextAiring, starts } = series;
		const start = timeOf(starts);
		const at = nextAiring?.at ?? (starts?.day ? start : null);
		return { series, at, hour: Boolean(nextAiring && !nextAiring.about), end: start === null ? null : endOf(series, start) };
	});
	const clock = ({ at, hour }: SeasonCard): number => (at !== null && hour ? new Date(at).getHours() * 60 + new Date(at).getMinutes() : 24 * 60);
	return [0, 1, 2, 3, 4, 5, 6, null].flatMap((day) => {
		const own = cards.filter(({ at }) => (at === null ? null : (new Date(at).getDay() + 6) % 7) === day);
		return own.length > 0 ? [{ day, cards: own.sort((a, b) => clock(a) - clock(b)) }] : [];
	});
}

/** "Dec 28 – Jan 3". */
export function spanText(from: number, last: number, intl: IntlState["intl"]): string {
	const day = (at: number): string => intl.formatDate(at, { day: "numeric", month: "short" });
	return `${day(from)} – ${day(last)}`;
}

const WEEKS = { back: 4, ahead: 8 } as const;
/** How far the arrows go. Trackers have little to say of what is further away. */
const REACH = { timeline: WEEKS, week: WEEKS, month: { back: 2, ahead: 2 }, season: { back: 4, ahead: 2 } } as const;

/** What the address asks for, with what is not offered left out. */
export type CalendarShown = {
	views: ReadonlyArray<CalendarView>;
	view: CalendarView;
	lists: ReadonlyArray<CalendarList>;
	list: CalendarList;
	format: CalendarFormat;
	/** Only what the sources had. */
	onSources: boolean;
	/** How many weeks, months or seasons from now, and how far the arrows still go. */
	step: number;
	reach: { back: number; ahead: number };
	/** The days shown. A season has its own. */
	from: number;
	to: number;
};

function stepOf(text: string | null, { back, ahead }: CalendarShown["reach"]): number {
	const step = Number.parseInt(text ?? "", 10);
	return Number.isNaN(step) ? 0 : Math.min(ahead, Math.max(-back, step));
}

/** `told`: somebody says what airs in a season, and of which format each series is. */
export function shownOf(params: URLSearchParams, now: number, told: boolean): CalendarShown {
	const views = told ? VIEWS : VIEWS.filter((one) => one !== "season");
	const view = views.find((one) => one === params.get("view")) ?? "timeline";
	const lists = told ? LISTS : LISTS.filter((one) => one !== "all");
	const reach = REACH[view];
	const step = stepOf(params.get("step"), reach);
	const startAt = view === "month" ? monthStart : weekStart;
	return {
		views,
		view,
		lists,
		list: lists.find((one) => one === params.get("list")) ?? "mine",
		format: (told && FORMAT_NAMES.find((one) => one === params.get("format"))) || "any",
		onSources: params.get("has") === "1",
		step,
		reach,
		from: startAt(now, step),
		to: startAt(now, step + 1),
	};
}
