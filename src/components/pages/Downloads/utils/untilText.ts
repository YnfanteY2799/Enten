import type { IntlState } from "@/utils/i18n/types.ts";

function daysAhead(date: Date): number {
	return Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
}

/** "until 23:00", "until tomorrow 09:00", "until Mon 09:00". `null`: "all week". */
export function untilText(at: number | null, { t, locale }: Pick<IntlState, "t" | "locale">): string {
	if (at === null) return t("downloads.schedule.allWeek");
	const date = new Date(at);
	const time = date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
	const days = daysAhead(date);
	if (days === 0) return t("downloads.schedule.untilTime", { time });
	if (days === 1) return t("downloads.schedule.untilTomorrow", { time });
	return t("downloads.schedule.untilDay", { time, day: date.toLocaleDateString(locale, { weekday: "short" }) });
}
