import type { IntlState } from "@/utils/i18n/types.ts";

/** "32m" and "1h 50m". Of more than a day nobody needs the minutes. */
export function delayText(minutes: number, intl: IntlState["intl"]): string {
	const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
	const of = (count: number, unit: "hour" | "minute"): string => intl.formatNumber(count, { style: "unit", unit, unitDisplay: "narrow" });
	if (hours === 0) return of(rest, "minute");
	return rest === 0 || hours >= 24 ? of(hours, "hour") : `${of(hours, "hour")} ${of(rest, "minute")}`;
}
