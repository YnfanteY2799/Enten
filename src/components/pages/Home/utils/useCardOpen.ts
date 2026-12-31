import { BookOpenIcon, PlayIcon, SpinnerGapIcon, type Icon } from "@phosphor-icons/react";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { resumeLabel } from "./words.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

export type CardOpen = {
	/** It starts. */
	busy: boolean;
	icon: Icon;
	/** "Resume E5 of Frieren", "Read Ch 12 of Berserk". */
	label: string;
	open: () => void;
};

/**
 * What the button of a card does, when what it goes on with is on this computer: an episode plays, a chapter opens in the reader. Else `null`.
 *
 * @example
 * ```tsx
 * const way = useCardOpen(item, mode);
 * {way && <button type="button" aria-label={way.label} onClick={way.open}><way.icon /></button>}
 * ```
 */
export default function useCardOpen(item: HomeBlockItem, mode: Mode): CardOpen | null {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const starting = usePlayerStore((state) => state.starting);

	// Constants
	const { fileId, seriesId, title, poster, unit } = item;
	if (fileId === undefined) return null;
	if (mode === "manga") {
		const name = unit ? unitName(unit, t) : "";
		return {
			busy: false,
			icon: BookOpenIcon,
			label: t("home.play.readLabel", { unit: name, title }),
			open: () => read({ fileId, name: `${title} ${name}`.trim() }),
		};
	}
	const busy = starting === fileId;
	return {
		busy,
		icon: busy ? SpinnerGapIcon : PlayIcon,
		label: resumeLabel(item, mode, t),
		open: () => play({ fileId, seriesId: seriesId ?? null, series: title, cover: poster ?? null, unit: unit ?? null, name: null, path: null }),
	};
}
