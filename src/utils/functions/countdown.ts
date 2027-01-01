import type { IntlState } from "@/utils/i18n/types.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const parts = [
	{ size: DAY, unit: "day" },
	{ size: HOUR, unit: "hour" },
	{ size: MINUTE, unit: "minute" },
] as const;

/** The two largest parts of what is left: days and hours, hours and minutes, or minutes. */
export function countdown(left: number, intl: IntlState["intl"]): Array<{ value: string; unit: string }> {
	const first = Math.max(
		0,
		parts.findIndex(({ size }) => left >= size),
	);
	const from = left < MINUTE ? 2 : first;
	return parts.slice(from, from + 2).map(({ size, unit }, index) => {
		const above = parts[from + index - 1]?.size;
		const count = Math.floor((index > 0 && above ? left % above : left) / size);
		const written = intl.formatNumberToParts(Math.max(unit === "minute" && index === 0 ? 1 : 0, count), { style: "unit", unit, unitDisplay: "short" });
		const pick = (wanted: boolean): string =>
			written
				.filter((part) => (part.type === "unit") === wanted)
				.map((part) => part.value)
				.join("")
				.trim();
		return { value: pick(false), unit: pick(true) };
	});
}

/** "1 day 2 hr": [`countdown`] as one text. */
export function countdownText(left: number, intl: IntlState["intl"]): string {
	return countdown(left, intl)
		.map(({ value, unit }) => `${value} ${unit}`)
		.join(" ");
}
