import { cardOf, cardsFor, MOVING_CARDS } from "../utils/catalog.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, type ReactNode } from "react";

import type { HomeBlock, HomeCard } from "@/api/Home/index.ts";

const LEGEND = "mb-2 text-[13px] font-medium text-foreground/85";
const INK = "bg-foreground/15";
const LINE = "block h-1 rounded-full bg-foreground/25";
const MOVE = "transition-transform duration-600 ease-out";

/** Each style in a few strokes, the height of the drawing. The ones that move do it under the pointer (`group/pick`). */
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
			<span className={cn("h-full w-5 rounded-lg", INK)} />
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
	obi: (
		<span className={cn("relative block h-10 w-7 overflow-hidden rounded-lg", INK)}>
			<span className="absolute inset-x-0 bottom-0 flex h-4 flex-col gap-0.5 border-t-2 border-primary bg-card p-1">
				<span className={cn(LINE, "w-full bg-foreground/45")} />
			</span>
		</span>
	),
	stamp: (
		<span className="mask-repeat-[repeat,no-repeat] block h-10.5 w-8 bg-foreground/20 mask-[radial-gradient(circle_at_center,transparent_1.4px,black_1.6px),linear-gradient(black,black)] mask-[5.33px_5.25px,26px_36px] mask-position-[-2.66px_-2.62px,center] p-1">
			<span className="block size-full bg-foreground/25" />
		</span>
	),
	photo: (
		<span className="block h-10 w-8.5 -rotate-3 rounded-[2px] p-1 pb-2.5 ring-1 ring-foreground/30 ring-inset">
			<span className={cn("block size-full", INK)} />
		</span>
	),
	tilt: (
		<span
			className={cn(
				MOVE,
				"block h-10 w-7 rounded-[5px] bg-linear-to-br from-foreground/35 to-foreground/12 motion-safe:group-hover/pick:transform-[perspective(90px)_rotateX(14deg)_rotateY(-26deg)]",
			)}
		/>
	),
	flip: (
		<span className={cn(MOVE, "relative block h-10 w-7 transform-3d motion-safe:group-hover/pick:rotate-y-180")}>
			<span className={cn("absolute inset-0 rounded-[5px] backface-hidden", INK)} />
			<span className="absolute inset-0 flex rotate-y-180 flex-col justify-center gap-1 rounded-[5px] border-t-2 border-primary p-1 ring-1 ring-foreground/20 backface-hidden ring-inset">
				<span className={cn(LINE, "w-full")} />
				<span className={cn(LINE, "w-2/3")} />
			</span>
		</span>
	),
	book: (
		<span className="relative block h-10 w-7 perspective-[160px]">
			<span className="absolute inset-0 flex flex-col items-end justify-center gap-1 rounded-r-lg p-1 ring-1 ring-foreground/20 ring-inset">
				<span className={cn(LINE, "w-3")} />
				<span className={cn(LINE, "w-2")} />
			</span>
			<span
				className={cn(
					MOVE,
					"absolute inset-0 origin-left rounded-r-lg border-l-2 border-primary bg-[color-mix(in_oklab,var(--foreground)_22%,var(--card))] motion-safe:group-hover/pick:-rotate-y-60",
				)}
			/>
		</span>
	),
	shoji: (
		<span className="relative flex h-10 w-8 justify-between overflow-hidden rounded-lg ring-1 ring-foreground/20 ring-inset">
			<span className="absolute inset-0 flex flex-col justify-center gap-1 p-2">
				<span className={cn(LINE, "w-full")} />
				<span className={cn(LINE, "w-2/3")} />
			</span>
			<span
				className={cn(
					MOVE,
					"relative h-full w-1/2 border-r border-foreground/50 bg-[color-mix(in_oklab,var(--foreground)_22%,var(--card))] motion-safe:group-hover/pick:-translate-x-3/4",
				)}
			/>
			<span
				className={cn(MOVE, "relative h-full w-1/2 bg-[color-mix(in_oklab,var(--foreground)_22%,var(--card))] motion-safe:group-hover/pick:translate-x-3/4")}
			/>
		</span>
	),
	season: (
		<span className={cn("relative block h-10 w-7 overflow-hidden rounded-[5px]", INK)}>
			<span
				className={cn(
					MOVE,
					"absolute inset-x-0 -top-3 h-14 bg-[radial-gradient(circle_at_25%_20%,var(--primary)_1.6px,transparent_2px),radial-gradient(circle_at_70%_45%,var(--primary)_1.6px,transparent_2px),radial-gradient(circle_at_35%_75%,var(--primary)_1.6px,transparent_2px)] motion-safe:group-hover/pick:translate-y-3",
				)}
			/>
		</span>
	),
	tide: (
		<span className={cn("relative block h-10 w-7 overflow-hidden rounded-[5px]", INK)}>
			<span className={cn(MOVE, "absolute inset-x-0 top-6 h-10 border-t-2 border-foreground/70 bg-primary/70 motion-safe:group-hover/pick:-translate-y-3")} />
		</span>
	),
	drift: (
		<span className={cn("relative block h-9 w-16 overflow-hidden rounded-[6px]", INK)}>
			<span className={cn(MOVE, "absolute inset-y-0 -left-4 flex items-end gap-1 motion-safe:group-hover/pick:translate-x-5")}>
				{["h-3", "h-6", "h-4", "h-7", "h-3"].map((height, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the strokes never move.
					<span key={index} className={cn("w-4 rounded-t-full bg-foreground/25", height)} />
				))}
			</span>
		</span>
	),
	foil: (
		<span className={cn("relative block h-10 w-7 overflow-hidden rounded-[5px] ring-1 ring-primary/60 ring-inset", INK)}>
			<span className={cn(MOVE, "absolute inset-y-0 left-0 w-3 -skew-x-12 bg-foreground/45 motion-safe:group-hover/pick:translate-x-6")} />
		</span>
	),
};

type CardStylesProps = { block: HomeBlock; onPick: (card: HomeCard) => void };

/**
 * *Card style* of a section, each as a small drawing: the Library's five (F172), *Obi*, *Stamp* and *Photo*, then the animated ones. Only the ones its items
 * and its layout can take; a layout that draws its own cards says so instead.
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
	const still = cards.filter((card) => !MOVING_CARDS.includes(card));
	const moving = cards.filter((card) => MOVING_CARDS.includes(card));

	const choices = (group: ReadonlyArray<HomeCard>): ReactNode => (
		<div className="grid grid-cols-3 gap-2 @md:grid-cols-4 @3xl:grid-cols-8">
			{group.map((card) => (
				<label
					key={card}
					className={cn(
						"group/pick flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-[16px] border px-1.5 pt-3 pb-2 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
						card === picked ? "border-primary bg-primary/8" : "border-border/70 hover:border-foreground/30",
					)}
				>
					<input type="radio" name={name} value={card} checked={card === picked} onChange={(): void => onPick(card)} className="sr-only" />
					<span aria-hidden className="grid h-11 place-items-center">
						{SKETCH[card]}
					</span>
					<span className={cn("max-w-full truncate text-[12.5px] font-medium", card === picked ? "text-foreground" : "text-muted-foreground")}>
						{t(`home.card.${card}`)}
					</span>
				</label>
			))}
		</div>
	);

	return (
		<div className="flex min-w-0 flex-col gap-5">
			<fieldset className="min-w-0">
				<legend className={LEGEND}>{t("setup.screens.card")}</legend>
				{cards.length === 0 ? <p className="text-[12.5px] text-pretty text-muted-foreground">{t("home.config.card.own")}</p> : choices(still)}
			</fieldset>
			{moving.length > 0 && (
				<fieldset className="min-w-0">
					<legend className={LEGEND}>{t("home.config.card.moving")}</legend>
					{choices(moving)}
					<p className="mt-2 text-[12.5px] text-pretty text-muted-foreground">{t("home.config.card.moving.hint")}</p>
				</fieldset>
			)}
		</div>
	);
}
