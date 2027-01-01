/** What one half hour of the week says: full speed, slow, or paused. The letters are how `bandwidth.week` keeps it. */
export type WeekSpeed = "f" | "s" | "p";

/** Half hours in a day. */
export const DAY_CELLS = 48;
/** 7 days × 48 half hours, Monday first. */
const WEEK_CELLS = 7 * DAY_CELLS;
/** 07:00 and 23:00, where the night ends and begins. */
const NIGHT = { ends: 14, begins: 46 };

export const FULL_WEEK = "f".repeat(WEEK_CELLS);
/** Downloads only run at night. */
export const NIGHT_WEEK = Array.from({ length: WEEK_CELLS }, (_, cell) => (cell % DAY_CELLS < NIGHT.ends || cell % DAY_CELLS >= NIGHT.begins ? "f" : "p")).join(
	"",
);

/** `bandwidth.week` as 336 letters. Anything else is full speed all week, as the engine reads it. */
export function readWeek(week: unknown): string {
	return typeof week === "string" && week.length === WEEK_CELLS && /^[fsp]+$/.test(week) ? week : FULL_WEEK;
}

export function speedAt(week: string, cell: number): WeekSpeed {
	const letter = week[cell];
	return letter === "s" || letter === "p" ? letter : "f";
}

/** The half hour of the week that `at` is in, by the clock of this computer. */
export function cellOf(at: Date): number {
	return ((at.getDay() + 6) % 7) * DAY_CELLS + at.getHours() * 2 + (at.getMinutes() >= 30 ? 1 : 0);
}

/**
 * The week with a rectangle painted: every half hour between the two, on every day between the two.
 *
 * @example
 * ```ts
 * paintWeek(FULL_WEEK, 18, 4 * DAY_CELLS + 35, "s"); // slow from 09:00 to 18:00, Monday to Friday
 * ```
 */
export function paintWeek(week: string, from: number, to: number, speed: WeekSpeed): string {
	const days = [Math.floor(from / DAY_CELLS), Math.floor(to / DAY_CELLS)];
	const hours = [from % DAY_CELLS, to % DAY_CELLS];
	const inside = (value: number, ends: ReadonlyArray<number>): boolean => value >= Math.min(...ends) && value <= Math.max(...ends);
	return Array.from(week, (letter, cell) => (inside(Math.floor(cell / DAY_CELLS), days) && inside(cell % DAY_CELLS, hours) ? speed : letter)).join("");
}

/** The speed in force and when it next changes. `until` is `null` when the whole week is the same. */
export type WeekWindow = { speed: WeekSpeed; until: Date | null };

/**
 * How long the speed of now lasts: walks the week forward to the first half hour with another one, over Sunday into Monday.
 *
 * @example
 * ```ts
 * weekWindow(NIGHT_WEEK, new Date()); // { speed: "p", until: today at 23:00 }
 * ```
 */
export function weekWindow(week: string, at: Date): WeekWindow {
	const start = cellOf(at);
	const speed = speedAt(week, start);
	for (let ahead = 1; ahead < WEEK_CELLS; ahead++) {
		if (speedAt(week, (start + ahead) % WEEK_CELLS) === speed) continue;
		// Through the calendar, not by adding milliseconds: a clock change in between must not shift the hour.
		return { speed, until: new Date(at.getFullYear(), at.getMonth(), at.getDate(), 0, ((start % DAY_CELLS) + ahead) * 30) };
	}
	return { speed, until: null };
}
