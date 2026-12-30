import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { scatter } from "@/components/ui/dither/dither.ts";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { CSSProperties } from "react";

/**
 * A piece of the series' art, another one for each episode. Some are from the cover, and each is as near as chance has it, so two that stand
 * side by side are never the same picture.
 */
function pieceOf({ banner, cover }: SeriesCard, number: number): CSSProperties | undefined {
	const upright = cover !== null && (banner === null || scatter(number * 5 + 2) < 0.36);
	const art = upright ? cover : banner;
	if (!art) return undefined;
	const x = Math.round(scatter(number * 7 + 3) * 100);
	const y = Math.round(12 + scatter(number * 13 + 5) * 62);
	const near = Math.round(scatter(number * 17 + 11) * 70);
	return {
		backgroundImage: `url("${encodeURI(art)}")`,
		backgroundPosition: `${String(x)}% ${String(y)}%`,
		backgroundSize: upright ? `${String(108 + near * 1.6)}% auto` : `auto ${String(140 + near)}%`,
	};
}

/**
 * The picture of an episode: one out of its own video (D-93), or else a piece of the series' art. AniList has no stills.
 *
 * `hidden`: it is blurred, for whoever does not want to see what comes. `shielded`: the spoiler shield says so.
 *
 * @example
 * ```ts
 * const { picture, hidden } = useStill(series, unit, page.shield.hides("picture", page.asSpoiler(unit)));
 * ```
 */
export default function useStill(
	series: SeriesCard,
	{ number, file, state, progress }: Unit,
	shielded: boolean,
): { picture: CSSProperties | undefined; hidden: boolean } {
	// Hooks
	const { value: library } = useSettingsSlice("library");

	const still = library.stills ? (file?.still ?? null) : null;
	if (!still) return { picture: pieceOf(series, number), hidden: false };
	const begun = state === "watched" || (progress !== null && progress.fraction > 0);
	return {
		picture: { backgroundImage: `url("${still}")`, backgroundPosition: "center", backgroundSize: "cover" },
		hidden: shielded || (library.blurStills && !begun),
	};
}
