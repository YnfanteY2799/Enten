import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PanelChoices from "../PanelChoices.tsx";
import PictureRows from "./PictureRows.tsx";
import { PanelTitle } from "../WatchPanel.tsx";

import type { Anime4kPreset, PlayerAction, WatchState } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

type Anime4kPanelProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
	onPick: (preset: Anime4kPreset) => void;
};

const PRESETS: ReadonlyArray<Anime4kPreset> = ["off", "fast", "balanced", "quality"];

/**
 * *Picture & Anime4K*: how the picture is shown, and Anime4K (F108): sharper lines for 720p and 1080p, at the cost of work for the graphics card.
 *
 * @example
 * ```tsx
 * <Anime4kPanel state={state} act={act} onPick={setPreset} />
 * ```
 */
export default function Anime4kPanel({ state, act, onPick }: Anime4kPanelProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<PanelChoices label="Anime4K" value={state.anime4k} onChange={onPick} options={PRESETS.map((value) => ({ value, label: t(`watch.anime4k.${value}`) }))} />
			<p className="mt-3 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.anime4k.about")}</p>
			<PanelTitle>{t("watch.picture")}</PanelTitle>
			<PictureRows state={state} act={act} />
		</>
	);
}
