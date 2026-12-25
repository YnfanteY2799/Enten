import type { ScheduleCell } from "@/types/common.ts";

/** 7 days × 48 half-hours, Monday first. */
const SCHEDULE_CELLS = 7 * 48;

/** RC-12's default week: limited 09:00–18:00 on weekdays, paused 20:00–23:00 on weekdays. */
export function defaultSchedule(): Array<ScheduleCell> {
	const cells: Array<ScheduleCell> = Array.from({ length: SCHEDULE_CELLS }, (): ScheduleCell => 0);
	for (let day = 0; day < 5; day++) {
		for (let slot = 18; slot < 36; slot++) cells[day * 48 + slot] = 1;
		for (let slot = 40; slot < 46; slot++) cells[day * 48 + slot] = 2;
	}
	return cells;
}

/** The rule in force and when it next changes. `until` is `null` when the whole week is the same. */
export type ScheduleWindow = { cell: ScheduleCell; until: Date | null };

/**
 * How long the current rule lasts: walks the week forward to the first half-hour with another state, wrapping past Sunday.
 *
 * @example
 * ```ts
 * scheduleWindow(defaultSchedule(), new Date()); // { cell: 0, until: tomorrow at 09:00 }
 * ```
 */
export function scheduleWindow(cells: ReadonlyArray<ScheduleCell>, at: Date): ScheduleWindow {
	const slotOfDay = at.getHours() * 2 + (at.getMinutes() >= 30 ? 1 : 0);
	const start = ((at.getDay() + 6) % 7) * 48 + slotOfDay;
	const cell = cells[start] ?? 0;
	for (let ahead = 1; ahead < SCHEDULE_CELLS; ahead++) {
		if ((cells[(start + ahead) % SCHEDULE_CELLS] ?? 0) === cell) continue;
		// Through the calendar, not by adding milliseconds: a clock change in between must not shift the hour.
		const until = new Date(at.getFullYear(), at.getMonth(), at.getDate(), 0, (slotOfDay + ahead) * 30);
		return { cell, until };
	}
	return { cell, until: null };
}
