import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cardOf, cardsFor } from "../utils/catalog.ts";
import { useId, type ReactNode } from "react";

import type { HomeBlock, HomeCard } from "@/api/Home/index.ts";

const INK = "bg-foreground/15";
const LINE = "block h-1 rounded-full bg-foreground/25";

/** Each style in a few strokes, the height of the drawing. */
const SKETCH: Record<HomeCard, ReactNode> = {
	poster: (
		<span className="flex h-full flex-col gap-1">
			<span className={cn("w-7 flex-1 rounded-[5px]", INK)} />
			<span className={cn(LINE, "w-5")} />
		</span>
	),
	spine: (
		<span className="flex h-full items-end gap-0.5 border-b-2 border-foreground/25">
			{["h-9", "h-8", "h-10", "h-9", "h-7"].map((height, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the strokes never move.
				<span key={index} className={cn("w-2 rounded-t-[2px]", height, INK)} />
			))}
		</span>
	),
	banner: (
		<span className={cn("flex h-9 w-16 flex-col justify-end rounded-[6px] p-1.5", INK)}>
			<span className={cn(LINE, "w-8 bg-foreground/45")} />
		</span>
	),
	info: (
		<span className="flex h-9 w-17 items-center gap-1.5 rounded-[6px] p-1 ring-1 ring-foreground/20 ring-inset">
			<span className={cn("h-full w-5 rounded-[4px]", INK)} />
			<span className="flex flex-1 flex-col gap-1">
				<span className={cn(LINE, "w-full")} />
				<span className={cn(LINE, "w-2/3")} />
				<span className={cn(LINE, "w-4/5")} />
			</span>
		</span>
	),
	minimal: (
		<span className="flex w-14 flex-col gap-1.5">
			<span className="h-0.5 w-full bg-primary" />
			<span className="block h-1.5 w-12 rounded-full bg-foreground/45" />
			<span className={cn(LINE, "w-8")} />
		</span>
	),
};

type CardStylesProps = { block: HomeBlock; onPick: (card: HomeCard) => void };

/**
 * *Card style* of a section: the Library's five (F172), each as a small drawing. Only the ones its items and its layout can take; a layout
 * that draws its own cards says so instead.
 *
 * @example
 * ```tsx
 * <CardStyles block={block} onPick={(card) => onChange({ card })} />
 * ```
 */
export default function CardStyles({ block, onPick }: CardStylesProps): ReactNode {
	// Hooks
	const name = useId();
	const t = useT();

	// Constants
	const cards = cardsFor(block);
	const picked = cardOf(block);

	return (
		<fieldset className="min-w-0">
			<legend className="mb-2 text-[13px] font-medium text-foreground/85">{t("setup.screens.card")}</legend>
			{cards.length === 0 ? (
				<p className="text-[12.5px] text-pretty text-muted-foreground">{t("home.config.card.own")}</p>
			) : (
				<div className="flex flex-wrap gap-2">
					{cards.map((card) => (
						<label
							key={card}
							className={cn(
								"flex min-w-22 flex-1 cursor-pointer flex-col items-center gap-2 rounded-[16px] border px-2 pt-3 pb-2 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
								card === picked ? "border-primary bg-primary/8" : "border-border/70 hover:border-foreground/30",
							)}
						>
							<input type="radio" name={name} value={card} checked={card === picked} onChange={(): void => onPick(card)} className="sr-only" />
							<span aria-hidden className="grid h-11 place-items-center">
								{SKETCH[card]}
							</span>
							<span className={cn("text-[12.5px] font-medium", card === picked ? "text-foreground" : "text-muted-foreground")}>
								{t(`setup.screens.card.${card}`)}
							</span>
						</label>
					))}
				</div>
			)}
		</fieldset>
	);
}
