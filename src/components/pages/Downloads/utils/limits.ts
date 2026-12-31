import type { Mode } from "@/types/common.ts";

/** What one thing weighs, in MB: a usual 1080p episode, and a manga volume. The sentences in `locales` name the same sizes. */
const ITEM_MB: Record<Mode, number> = { anime: 1024, manga: 200 };

/** The name of a game as people say it: without the `.exe`. */
export function gameName(file: string): string {
	return file.replace(/\.exe$/i, "");
}

/** What Gaming mode can slow everything to, in KiB/s. One second of a 1080p episode is about 1 MB, so these still let something through. */
export const GAMING_SPEEDS: ReadonlyArray<number> = [512, 1024, 2048, 5120];

/** A limit as the number people pick: MB/s, without the unit. */
export function limitLabel(kbps: number): string {
	return String(Math.round((kbps / 1024) * 100) / 100);
}

/** The sentence that explains a limit. `0` is no limit. */
export function limitHintKey(direction: "down" | "up", mode: Mode, mbps: number): string {
	if (mbps <= 0) return `downloads.limits.${direction}Free`;
	if (direction === "up") return "downloads.limits.up";
	return mode === "anime" ? "downloads.limits.episode" : "downloads.limits.volume";
}

/**
 * How long one episode or volume takes at this speed, rounded the way you would say it.
 *
 * @example
 * ```ts
 * transferTime("anime", 5, "en"); // "3 min"
 * ```
 */
export function transferTime(mode: Mode, mbps: number, locale: string): string {
	if (mbps <= 0) return "";
	const seconds = ITEM_MB[mode] / mbps;
	const [value, unit] =
		seconds < 55
			? [Math.max(5, Math.round(seconds / 5) * 5), "second"]
			: seconds < 5400
				? [Math.round(seconds / 60), "minute"]
				: [Math.round(seconds / 3600), "hour"];
	return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(value);
}
