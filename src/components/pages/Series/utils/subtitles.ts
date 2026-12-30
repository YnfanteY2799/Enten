import { open } from "@tauri-apps/plugin-dialog";

import type { NewSubtitle, SubtitleReason } from "@/api/Library/index.ts";

/** What Enten takes for a subtitle (`layout.rs`). */
const KINDS: ReadonlyArray<string> = ["srt", "ass", "ssa", "sub", "idx", "mks", "vtt", "sup"];

/** Each language with what files call it, besides its own code. */
const CALLED: Readonly<Record<string, ReadonlyArray<string>>> = {
	en: ["eng", "english", "ingles", "inglés"],
	es: ["spa", "esp", "spanish", "espanol", "español", "castellano", "latino", "lat"],
	pt: ["por", "ptbr", "portuguese", "portugues", "português", "brazilian"],
	fr: ["fre", "fra", "french", "francais", "français"],
	de: ["ger", "deu", "german", "deutsch"],
	it: ["ita", "italian", "italiano"],
	ja: ["jpn", "jap", "jp", "japanese"],
	ko: ["kor", "kr", "korean"],
	zh: ["chi", "zho", "chs", "cht", "chinese"],
	ar: ["ara", "arabic"],
	ru: ["rus", "russian"],
	pl: ["pol", "polish", "polski"],
	nl: ["dut", "nld", "dutch"],
	tr: ["tur", "turkish"],
	vi: ["vie", "vietnamese"],
	th: ["tha", "thai"],
	id: ["ind", "indonesian"],
	ca: ["cat", "catalan", "català"],
};

export const SUBTITLE_LANGUAGES: ReadonlyArray<string> = Object.keys(CALLED);

const REASONS: ReadonlySet<string> = new Set<SubtitleReason>([
	"already_there",
	"type_mismatch",
	"not_subtitle",
	"no_permission",
	"file_missing",
	"disk_full",
	"in_use",
	"threat",
	"not_checked",
]);

/** Trying these again changes nothing. */
const FOR_GOOD: ReadonlySet<string> = new Set<SubtitleReason>(["already_there", "type_mismatch", "not_subtitle", "threat"]);

export function canRetry(reason: string): boolean {
	return !FOR_GOOD.has(reason);
}

/** The key of why one stayed out. */
export function leftKey(reason: string): string {
	return `series.subtitle.left.${REASONS.has(reason) ? reason : "other"}`;
}

export function fileName(path: string): string {
	return path.split(/[\\/]/).pop() ?? path;
}

/**
 * The language the end of a file's name says: `Show - 01.es-419.srt`, `[Group] Show 01 (English).ass`. `null` when it says none; a word in the
 * title of the show is not one.
 */
export function languageOf(path: string): string | null {
	const words = fileName(path)
		.replace(/\.[^.]+$/, "")
		.toLowerCase()
		.split(/[\s._()[\]-]+/)
		.filter(Boolean);
	// The first word is the show. After the language can come its region, or what kind of subtitles they are.
	for (const word of words.slice(1).slice(-3).reverse()) {
		const found = SUBTITLE_LANGUAGES.find((code) => code === word || CALLED[code]?.includes(word));
		if (found) return found;
	}
	return null;
}

/** Asks for the files. Empty when none was picked. */
export async function pickSubtitles(title: string, kind: string): Promise<ReadonlyArray<NewSubtitle>> {
	const picked = await open({ multiple: true, title, filters: [{ name: kind, extensions: [...KINDS] }] });
	const paths = picked ?? [];
	// `.idx` and `.sub` are one. Enten takes the other half along.
	const alone = paths.filter((path) => !(/\.sub$/i.test(path) && paths.some((other) => other.toLowerCase() === path.toLowerCase().replace(/sub$/, "idx"))));
	return alone.map((path) => ({ path, lang: languageOf(path) }));
}
