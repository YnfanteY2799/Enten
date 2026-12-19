import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export type NumRange = {
	start: number;
	end: number;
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
	group?: string;
	version?: number;
	crc?: string;
	extension?: string;
	extras: Array<string>;
};

export function parseTitle(title: string, mode: Mode): Promise<ParsedRelease> {
	return invoke<ParsedRelease>("parse_title", { title, mode });
}
