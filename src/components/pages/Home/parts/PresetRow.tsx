import { matchingPreset, PRESETS, sectionKind, type PresetId } from "../utils/catalog.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type PresetRowProps = { blocks: ReadonlyArray<HomeBlock>; onPick: (preset: PresetId) => void };

/**
 * Whole layouts to start from, each with the marks of its sections. Picking one takes the place of this mode's layout, with Undo.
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
		<fieldset aria-label={t("home.presets")} className="grid min-w-0 grid-cols-2 gap-2.5 @2xl:grid-cols-3 @5xl:grid-cols-6">
			{PRESETS.map(({ id, parts }) => {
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
							"flex flex-col items-start gap-1 rounded-[20px] border px-4 py-3.5 text-left transition-colors",
							on ? "border-primary/60 bg-primary/10" : "border-border/70 bg-card/60 hover:border-primary/40 hover:bg-card",
						)}
					>
						<span className="font-heading text-[16px] font-semibold text-foreground">{t(`home.preset.${id}`)}</span>
						<span className="flex-1 text-[12.5px] leading-snug text-pretty text-muted-foreground">{t(`home.preset.${id}.say`)}</span>
						<span aria-hidden className="mt-2 flex gap-1.5 text-primary">
							{parts.map((part) => {
								const type = typeof part === "string" ? part : part[0];
								const { icon: PartIcon } = sectionKind(type);
								return <PartIcon key={type} weight="duotone" className="size-4" />;
							})}
						</span>
					</button>
				);
			})}
		</fieldset>
	);
}
