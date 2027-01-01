import type { CalendarArrangement, CalendarCardId, CalendarSectionId } from "@/stores/settingsStore.ts";
import type { CalendarView } from "./shown.ts";

/** Before this one, or the last of the page or of the column. */
export type CalendarPlace = CalendarSectionId | "main-end" | "side-end";

/** Those that fit in the column beside the days. */
const CARDS: ReadonlyArray<CalendarCardId> = ["next", "planner", "delays"];

/** A week and a month leave room beside them. The hours of the timeline and the covers of a season want the whole row. */
const UNDER: CalendarArrangement = { main: ["today", "days", ...CARDS], side: [] };
const BESIDE: CalendarArrangement = { main: ["today", "days"], side: [...CARDS] };

/** Until the user moves one. */
const USUAL: Readonly<Record<CalendarView, CalendarArrangement>> = { timeline: UNDER, week: BESIDE, month: BESIDE, season: UNDER };

export function isCard(id: string): id is CalendarCardId {
	return CARDS.some((card) => card === id);
}

/** What was saved for a view, each section once. One that is not in it, such as one that came with an update, goes where it usually is. */
export function arrangementOf(saved: Partial<CalendarArrangement> | undefined, view: CalendarView): CalendarArrangement {
	const usual = USUAL[view];
	const side = [...new Set((saved?.side ?? []).filter(isCard))];
	const main = [...new Set((saved?.main ?? []).filter((id) => UNDER.main.includes(id) && !side.some((card) => card === id)))];
	const isMissing = (id: CalendarSectionId): boolean => !main.includes(id) && !side.some((card) => card === id);
	return { main: [...main, ...usual.main.filter(isMissing)], side: [...side, ...usual.side.filter(isMissing)] };
}

function inserted<T extends string>(list: ReadonlyArray<T>, id: T, before: string): Array<T> {
	const names: ReadonlyArray<string> = list;
	const at = names.indexOf(before);
	return at < 0 ? [...list, id] : [...list.slice(0, at), id, ...list.slice(at)];
}

/** What is not shown now, like the planner in manga, keeps its neighbours. */
export function withMoved(all: CalendarArrangement, id: CalendarSectionId, before: CalendarPlace): CalendarArrangement {
	const main = all.main.filter((one) => one !== id);
	const side = all.side.filter((one) => one !== id);
	const isBeside = before === "side-end" || side.some((one) => one === before);
	return isBeside && isCard(id) ? { main, side: inserted(side, id, before) } : { main: inserted(main, id, before), side };
}

/** One place earlier or later, as the page is read: a card goes through the column beside the days on its way down. */
export function stepped({ main, side }: CalendarArrangement, id: CalendarSectionId, by: -1 | 1): CalendarPlace | null {
	const under = main.indexOf("days") + 1;
	const places: Array<CalendarPlace> = isCard(id) ? [...main.slice(0, under), ...side, "side-end", ...main.slice(under), "main-end"] : [...main, "main-end"];
	return places.filter((one) => one !== id)[places.indexOf(id) + by] ?? null;
}
