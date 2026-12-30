import { languageName } from "@/components/pages/Watch/utils/words.ts";
import { clockText } from "@/components/session/utils/players.ts";

import type { MediaLine, VideoDetails } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** What people call them, for what mpv says. */
const CODECS: Readonly<Record<string, string>> = {
	h264: "H.264",
	mpeg2video: "MPEG-2",
	mpeg4: "MPEG-4",
	opus: "Opus",
	vorbis: "Vorbis",
	ac3: "Dolby Digital",
	eac3: "Dolby Digital Plus",
	truehd: "Dolby TrueHD",
	subrip: "SRT",
	webvtt: "WebVTT",
	mov_text: "MP4",
	hdmv_pgs_subtitle: "PGS",
	dvd_subtitle: "VobSub",
};

const HDR: Readonly<Record<string, string>> = { pq: "HDR10", hlg: "HLG", dv: "Dolby Vision" };

export function codecName(codec: string): string {
	return CODECS[codec] ?? (codec.startsWith("pcm") ? "PCM" : codec.toUpperCase());
}

/** "1920 × 1080 · HEVC · 10-bit · HDR10". */
export function pictureText({ width, height, codec, depth, hdr }: VideoDetails, t: IntlState["t"]): string {
	const parts = [
		width && height ? `${String(width)} × ${String(height)}` : null,
		codec && codecName(codec),
		depth && t("series.details.bits", { n: depth }),
		hdr && (HDR[hdr] ?? hdr),
	];
	return parts.filter(Boolean).join(" · ");
}

export function lengthText({ durationS }: VideoDetails): string | null {
	return durationS === null ? null : clockText(durationS);
}

/** The name of a track, and what else is known of it: "Japanese", "Commentary · FLAC". One without either has its number. */
export function lineText({ lang, title, codec }: MediaLine, at: number, { t, locale }: Pick<IntlState, "t" | "locale">): { name: string; more: string } {
	const known = lang ? languageName(lang, locale) : null;
	const own = title && title !== known ? title : null;
	return {
		name: known ?? own ?? t("watch.track", { n: at + 1 }),
		more: [known && own, codec && codecName(codec)].filter(Boolean).join(" · "),
	};
}
