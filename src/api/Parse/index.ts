import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/types/common.ts";

export type NumRange = {
	start: number;
	end: number;
};

/** Languages a release name states, as BCP 47 codes (`ja`, `en`, `es`, `es-419`, `es-ES`…). */
export type ReleaseLanguages = {
	audio?: Array<string>;
	subs?: Array<string>;
	/** Named without saying audio or subtitles, like `[JAP/ENG/SPA]`. */
	unspecified?: Array<string>;
	dualAudio?: boolean;
	multiAudio?: boolean;
	multiSubs?: boolean;
};

export type ParsedRelease = {
	kind: Mode;
	title: string;
	altTitles: Array<string>;
	season?: number;
	episodes?: NumRange;
	chapters?: NumRange;
	volumes?: NumRange;
	isBatch: boolean;
	resolution?: string;
	videoCodec?: string;
	source?: string;
	audio?: string;
	subsLang?: string;
	languages?: ReleaseLanguages;
	group?: string;
	version?: number;
	crc?: string;
	extension?: string;
	extras: Array<string>;
};

export function parseTitle(title: string, mode: Mode): Promise<ParsedRelease> {
	return invoke<ParsedRelease>("parse_title", { title, mode });
}
