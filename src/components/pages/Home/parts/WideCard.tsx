import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useCardOpen from "../utils/useCardOpen.ts";
import { cn } from "@/utils/functions/helpers.ts";
import DriftPicture from "./DriftPicture.tsx";
import { Link } from "react-router";
import PlayMark from "./PlayMark.tsx";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type WideCardProps = {
	mode: Mode;
	item: HomeBlockItem;
	/** The large one of a feature: it fills the height it is given, with its cover beside the name. */
	lead?: boolean;
	/** Its place in the section, where the order is yours. */
	place?: number;
	/** The *Drift* style: the picture pans by itself. The number, its place from 0, keeps neighbours out of step. */
	drift?: number;
	className?: string;
};

type WideWordsProps = Required<Pick<WideCardProps, "mode" | "item" | "lead">> & {
	/** Over the button that fills the card: only the name is a link. */
	isOver: boolean;
};

/** Its cover when it is the large one, its name, and how much is left. */
function WideWords({ mode, item, lead, isOver }: WideWordsProps): ReactNode {
	// Constants
	const note = noteText(item.note, mode, useIntl());
	const name = cn("line-clamp-2 font-heading font-bold", lead ? "text-[26px] leading-tight text-balance" : "text-[17px] leading-snug");

	return (
		<span className={cn("flex items-end gap-5 text-white", isOver && "pointer-events-none relative", lead ? "p-5 @3xl:p-6" : "px-4 pb-4")}>
			{lead && (item.frame ?? item.banner) && <Cover item={item} className="aspect-2/3 w-26 shrink-0 rounded-(--pic,14px) shadow-lg ring-1 ring-white/20" />}
			<span className="min-w-0 pb-0.5">
				{isOver ? (
					<Link
						title={item.title}
						to={itemPath(item)}
						className={cn(
							name,
							"pointer-events-auto rounded-sm underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-solid",
						)}
					>
						{item.title}
					</Link>
				) : (
					<span title={item.title} className={name}>
						{item.title}
					</span>
				)}
				{note && <span className={cn("mt-1 block truncate text-white/85 tabular-nums", lead ? "text-[14px]" : "text-[12.5px]")}>{note}</span>}
			</span>
		</span>
	);
}

/**
 * A series you are in the middle of, on its wide picture: where you are, its name, and how much is left (Continue, Tonight).
 *
 * An episode or a chapter that is on this computer goes on where it was left with one click anywhere on the card (F160); its name still opens the series.
 * Every other card is one link to the series.
 *
 * Why its own dark edge and white words: they lie on artwork, so they cannot follow the theme.
 *
 * @example
 * ```tsx
 * <WideCard mode="anime" item={item} className="w-80" />
 * ```
 */
export default function WideCard({ mode, item, lead = false, place, drift, className }: WideCardProps): ReactNode {
	// Hooks
	const way = useCardOpen(item, mode);

	// Constants
	const tag = place ?? (item.unit && unitTag(item.unit.number, mode, item.unit.kind));
	const frame = cn(
		"group/card relative isolate flex min-w-0 flex-col justify-end overflow-hidden rounded-(--pic,24px) shadow-[0_18px_36px_-24px_rgb(0_0_0/0.6)] ring-1 ring-foreground/10",
		lead ? "h-full" : "aspect-16/9",
		className,
	);
	const face = (
		<>
			{drift === undefined ? (
				<Cover
					wide
					item={item}
					className="absolute inset-0 -z-10 transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
				/>
			) : (
				<DriftPicture index={drift}>
					<Cover wide item={item} className="size-full" />
				</DriftPicture>
			)}
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/35 to-black/5" />
			{tag && (
				<span className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[11.5px] leading-none font-semibold text-white tabular-nums">
					{tag}
				</span>
			)}
			{way && (
				<button
					type="button"
					data-play
					aria-disabled={way.busy}
					aria-label={way.label}
					onClick={way.open}
					// The card shows the ring. The stronger one is drawn here, and the card cuts what is outside.
					className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none [--enten-focus-offset:-3px]"
				/>
			)}
			{way && <PlayMark busy={way.busy} icon={way.icon} large={lead} />}
			<WideWords mode={mode} item={item} lead={lead} isOver={Boolean(way)} />
			{item.progress !== undefined && (
				<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
					<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${item.progress})` }} />
				</span>
			)}
		</>
	);

	return way ? (
		// The button fills the card, which cuts off a ring drawn round it: the card wears it instead.
		<div
			className={cn(
				frame,
				"has-[[data-play]:focus-visible]:outline-2 has-[[data-play]:focus-visible]:outline-offset-2 has-[[data-play]:focus-visible]:outline-ring",
			)}
		>
			{face}
		</div>
	) : (
		<Link to={itemPath(item)} className={cn(FOCUS_RING, frame)}>
			{face}
		</Link>
	);
}
