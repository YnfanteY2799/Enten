import type { ScheduleCell } from "./utils.ts";

/** Speed cap while a "limited" cell is active, in MB/s. RC-12 hard-codes 2. */
export const LIMITED_SPEED = 2;

export type ScheduleNow = { cell: ScheduleCell; label: string; toneClass: string };

/** 7 days × 48 half-hours, Monday first. */
export const SCHEDULE_CELLS = 7 * 48;

/** RC-12's default week: limited 09:00–18:00 on weekdays, paused 20:00–23:00 on weekdays. */
export function defaultSchedule(): Array<ScheduleCell> {
	const cells: Array<ScheduleCell> = Array.from({ length: SCHEDULE_CELLS }, (): ScheduleCell => 0);
	for (let day = 0; day < 5; day++) {
		for (let slot = 18; slot < 36; slot++) cells[day * 48 + slot] = 1;
		for (let slot = 40; slot < 46; slot++) cells[day * 48 + slot] = 2;
	}
	return cells;
}

/** What the schedule says right now. Monday-first index, same as RC-12. */
export function scheduleNow(cells: ReadonlyArray<ScheduleCell>, at: Date): ScheduleNow {
	const day = (at.getDay() + 6) % 7;
	const slot = at.getHours() * 2 + (at.getMinutes() >= 30 ? 1 : 0);
	const cell = cells[day * 48 + slot] ?? 0;
	if (cell === 2) return { cell, label: "Paused by schedule", toneClass: "text-amber-600 dark:text-amber-400" };
	if (cell === 1) return { cell, label: `Limited by schedule · ${String(LIMITED_SPEED)} MB/s`, toneClass: "text-sky-600 dark:text-sky-400" };
	return { cell, label: "Full speed", toneClass: "text-muted-foreground" };
}

/** The speed the queue really runs at once the schedule is applied. */
export function effectiveSpeed(speed: number, now: ScheduleNow): number {
	if (now.cell === 2) return 0;
	return now.cell === 1 ? Math.min(speed, LIMITED_SPEED) : speed;
}
