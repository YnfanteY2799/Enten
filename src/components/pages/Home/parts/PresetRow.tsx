import { matchingPreset, PRESETS, type PresetId } from "../utils/catalog.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type PresetRowProps = { blocks: ReadonlyArray<HomeBlock>; onPick: (preset: PresetId) => void };

/**
 * *Start from*: whole layouts, one pill each. Picking one takes the place of this mode's layout, with Undo. The one Home still matches is lit.
 *
 * @example
 * ```tsx
 * <PresetRow blocks={board.blocks} onPick={board.start} />
 * ```
 */
export default function PresetRow({ blocks, onPick }: PresetRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const current = matchingPreset(blocks);

	return (
		<fieldset aria-label={t("home.presets")} className="flex min-w-0 flex-wrap items-center gap-2">
			<span aria-hidden className="mr-1.5 text-[12px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
				{t("home.presets")}
			</span>
			{PRESETS.map(({ id }) => {
				const on = id === current;
				return (
					<button
						key={id}
						type="button"
						aria-pressed={on}
						onClick={(): void => {
							if (!on) onPick(id);
						}}
						className={cn(
							FOCUS_RING,
							"rounded-[22px] border px-4 py-2 text-left transition-colors",
							on ? "border-primary/60 bg-primary/10" : "border-border bg-card/75 hover:border-foreground/30 hover:bg-card",
						)}
					>
						<span className="block text-[13.5px] font-semibold text-foreground">{t(`home.preset.${id}`)}</span>
						<span className="block text-[12px] text-muted-foreground">{t(`home.preset.${id}.say`)}</span>
					</button>
				);
			})}
		</fieldset>
	);
}
