import type { LibraryNames } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

export type NameKind = keyof LibraryNames;

/** The two kinds of a mode, as Settings lists them. */
export const KINDS: Record<Mode, ReadonlyArray<NameKind>> = { anime: ["episode", "film"], manga: ["volume", "chapter"] };

/** What a button writes, by the word in `settings.names.piece.*`. */
const TEXT = {
	title: "{title}",
	season: "{season:02}",
	ep: "{ep:02}",
	vol: "{vol:02}",
	ch: "{ch:03}",
	unit: "{unit}",
	group: "{group}",
	res: "{res}",
	year: "{year}",
	folder: "/",
} as const;

export type NamePiece = keyof typeof TEXT;

/** The pieces each kind can have, as `library/naming.rs` allows them. */
export const PIECES: Record<NameKind, ReadonlyArray<NamePiece>> = {
	episode: ["title", "season", "ep", "unit", "group", "res", "year", "folder"],
	film: ["title", "group", "res", "year", "folder"],
	volume: ["title", "vol", "unit", "group", "year", "folder"],
	chapter: ["title", "vol", "ch", "unit", "group", "year", "folder"],
};

export function pieceText(piece: NamePiece): string {
	return TEXT[piece];
}

/** The first piece that this kind cannot have, as it is written. `null`: a bracket that is not closed. */
export function strangePiece(kind: NameKind, template: string): string | null {
	const known = new Set<string>(PIECES[kind]);
	const strange = [...template.matchAll(/\{([^{}]*)\}/g)].find(([, inner = ""]) => {
		const [name = "", digits] = inner.split(":");
		const counts = ["season", "ep", "vol", "ch"].includes(name);
		return !known.has(name) || (digits !== undefined && !(counts && /^0*[1-4]$/.test(digits)));
	});
	return strange?.[0] ?? null;
}
