import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { PlayTarget } from "@/stores/playerStore.ts";
import type { Mode } from "@/types/common.ts";

/**
 * The episode a card of *Continue* goes on with, when it is on this computer. Manga has no player: its reader is M10.
 *
 * @example
 * ```ts
 * const target = targetOfCard(item, mode);
 * if (target) play(target);
 * ```
 */
export function targetOfCard({ fileId, seriesId, title, poster, unit }: HomeBlockItem, mode: Mode): PlayTarget | null {
	if (mode !== "anime" || fileId === undefined) return null;
	return { fileId, seriesId: seriesId ?? null, series: title, cover: poster ?? null, unit: unit ?? null, name: null, path: null };
}
