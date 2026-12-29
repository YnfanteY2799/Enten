import type { HealthFile, LibraryItem, ProblemKind } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** A series with files that something is wrong with. */
export type HealthSeries = { item: LibraryItem; files: ReadonlyArray<HealthFile> };

/** Those that cannot be played to their end come first. */
const WORST: ReadonlyArray<ProblemKind> = ["broken", "cut", "holes", "short", "silent", "long", "audio", "subs"];

function rank({ files }: HealthSeries): number {
	return Math.min(...files.flatMap(({ problems }) => problems.map(({ kind }) => WORST.indexOf(kind))));
}

/** By series, the worst first. Those that are not in the library now are left out. */
export function healthBySeries(files: ReadonlyArray<HealthFile>, items: ReadonlyArray<LibraryItem>): ReadonlyArray<HealthSeries> {
	const groups = new Map<number, Array<HealthFile>>();
	for (const one of files) groups.set(one.seriesId, [...(groups.get(one.seriesId) ?? []), one]);
	return items
		.flatMap((item) => {
			const own = groups.get(item.seriesId);
			return own ? [{ item, files: own }] : [];
		})
		.sort((a, b) => rank(a) - rank(b));
}

/** "Japanese, English". */
export function languageNames(codes: ReadonlyArray<string>, locale: string): string {
	const names = new Intl.DisplayNames([locale], { type: "language", fallback: "code" });
	return codes
		.map((code) => {
			try {
				return names.of(code) ?? code;
			} catch {
				return code;
			}
		})
		.join(", ");
}

/** "14:10", "1:02:10". */
function clock(seconds: number): string {
	const whole = Math.round(seconds);
	const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor((whole % 3600) / 60), whole % 60];
	const end = String(rest).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${end}` : `${minutes}:${end}`;
}

/** What is wrong with a file, in a sentence each. */
export function problemWords({ problems, durationS, expectedS, audio, subs }: HealthFile, t: IntlState["t"], locale: string): ReadonlyArray<string> {
	return problems.map(({ kind }) =>
		t(`library.health.${kind}`, {
			long: durationS === null ? "" : clock(durationS),
			usual: expectedS === null ? "" : clock(expectedS),
			langs: languageNames(kind === "subs" ? subs : audio, locale),
		}),
	);
}
