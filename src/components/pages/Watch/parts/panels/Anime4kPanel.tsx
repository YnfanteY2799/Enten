import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PanelChoices from "../PanelChoices.tsx";

import type { Anime4kPreset } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

const PRESETS: ReadonlyArray<Anime4kPreset> = ["off", "fast", "balanced", "quality"];

/**
 * *Anime4K* (F108): sharper lines for 720p and 1080p, at the cost of work for the graphics card.
 *
 * @example
 * ```tsx
 * <Anime4kPanel preset="off" onPick={setPreset} />
 * ```
 */
export default function Anime4kPanel({ preset, onPick }: { preset: Anime4kPreset; onPick: (preset: Anime4kPreset) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<PanelChoices label="Anime4K" value={preset} onChange={onPick} options={PRESETS.map((value) => ({ value, label: t(`watch.anime4k.${value}`) }))} />
			<p className="mt-3 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.anime4k.about")}</p>
		</>
	);
}
