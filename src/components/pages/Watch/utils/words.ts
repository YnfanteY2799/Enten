import type { Arriving, Chapter, Dialogue, MarkType, WatchTrack } from "@/api/Player/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** For a page without a video. */
export const FACES: Array<string> = ["(・_・?)", "(｡•́︿•̀｡)", "┐(￣ヘ￣)┌"];

/** What files write (`jpn`), as the browser knows it. */
const SHORT: Record<string, string> = { fre: "fr", ger: "de", chi: "zh", dut: "nl", cze: "cs", gre: "el", per: "fa", rum: "ro", slo: "sk", may: "ms" };

/** "Japanese", "español latinoamericano". A code nobody knows stays as it is. */
export function languageName(code: string, locale: string): string {
	const tag = SHORT[code.toLowerCase()] ?? code;
	try {
		const name = new Intl.DisplayNames([locale], { type: "language" }).of(tag) ?? tag;
		return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
	} catch {
		return code;
	}
}

/** "English · Full", "Track 3". */
export function trackName({ lang, title, id }: WatchTrack, { t, locale }: Pick<IntlState, "t" | "locale">): string {
	const known = lang && lang !== "und" ? languageName(lang, locale) : null;
	const parts = [known, title !== known ? title : null].filter(Boolean);
	return parts.length > 0 ? parts.join(" · ") : t("watch.track", { n: id });
}

/** "+0.25 s". */
export function delayText(ms: number, locale: string): string {
	return `${new Intl.NumberFormat(locale, { signDisplay: "exceptZero", minimumFractionDigits: 2 }).format(ms / 1000)} s`;
}

/** To find a text without its accents. */
export function fold(text: string): string {
	return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

export const DIALOGUE: ReadonlyArray<Dialogue> = ["off", "more", "most"];

/** The ones to pick from. */
export const SPEEDS: ReadonlyArray<number> = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];

/** The next one up or down the list. */
export function speedAfter(now: number, faster: boolean): number {
	const beyond = SPEEDS.filter((rate) => (faster ? rate > now + 0.01 : rate < now - 0.01));
	return beyond[faster ? 0 : beyond.length - 1] ?? now;
}

/** Where the chapter before or after starts. A few seconds into one, *before* is its own start. */
export function chapterBeside(chapters: ReadonlyArray<Chapter>, now: number, forward: boolean): Chapter | null {
	const there = chapters.filter(({ startS }) => (forward ? startS > now + 0.5 : startS < now - 3));
	return there[forward ? 0 : there.length - 1] ?? null;
}

export const MARK_SHORT: Record<MarkType, string> = { op: "OP", ed: "ED", recap: "…" };

const CODECS: Record<string, string> = {
	hevc: "HEVC",
	h264: "H.264",
	av1: "AV1",
	vp9: "VP9",
	vp8: "VP8",
	vc1: "VC-1",
	mpeg2video: "MPEG-2",
	mpeg4: "MPEG-4",
	wmv3: "WMV",
};

export function codecName(codec: string): string {
	return CODECS[codec] ?? codec.toUpperCase();
}

/** What to say of a download that plays. The first thing that stands in the way counts. */
export function arrivingWord({ stage, keepsUp, fraction }: Arriving): "arriving" | "paused" | "checking" | "slow" | "here" {
	// The rest of a pack still arrives.
	if (stage !== "checking" && fraction >= 1) return "here";
	return stage === "arriving" && keepsUp === false ? "slow" : stage;
}
