import { isOrdered } from "../utils/catalog.ts";
import { itemPath, noteText, resumeLabel, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { CaretRightIcon, PlayIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import usePlay from "@/components/session/utils/usePlay.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import { targetOfCard } from "../utils/play.ts";
import { Arrive } from "./Entrance.tsx";
import Cover from "./Cover.tsx";

import type { HomeBlockItem, HomeBlockType, HomeCard } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SeriesRowProps = {
	mode: Mode;
	type: HomeBlockType;
	item: HomeBlockItem;
	/** Its place in the section, from 0. The plan and a ranking show it. */
	index: number;
	placed?: boolean;
	/** What stands before the name: the cover, the banner, a strip of its colour, or nothing. */
	style?: HomeCard;
};

/** More left than this and dots stop being countable: the note says the number. */
const MAX_PIPS = 6;

/** One dot for each unit still to go. The finale's last one is a ring, the end itself. */
function Pips({ count, finale }: { count: number; finale: boolean }): ReactNode {
	return (
		<span aria-hidden className="flex items-center gap-1.5">
			{Array.from({ length: count }, (_, place) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: the dots are all the same and never move.
					key={place}
					className={cn("size-2 rounded-full", finale && place === count - 1 ? "ring-2 ring-primary ring-inset" : "bg-primary")}
				/>
			))}
		</span>
	);
}

/**
 * A series as one line of a list. *Almost finished* and *Finale soon* count down what is left in dots, and an episode of *Continue* that is
 * on this computer has its play button at the end.
 *
 * @example
 * ```tsx
 * <SeriesRow mode="anime" type="almost_done" item={item} index={0} />
 * ```
 */
export default function SeriesRow({ mode, type, item, index, placed = isOrdered(type), style = "poster" }: SeriesRowProps): ReactNode {
	// Hooks
	const words = useIntl();
	const play = usePlay();
	const starting = usePlayerStore((state) => state.starting);

	// Constants
	const target = targetOfCard(item, mode);
	const busy = target !== null && starting === target.fileId;
	const note = noteText(item.note, mode, words);
	const both = (style === "info" || style === "minimal") && item.native !== item.title;
	const left = item.note?.kind === "left" || item.note?.kind === "finale" ? item.note.count : 0;

	return (
		<Arrive className="flex items-center gap-1 border-b border-border/50 last:border-b-0">
			<Link
				to={itemPath(item)}
				className={cn(
					FOCUS_RING,
					"group/row -mx-2 flex min-w-0 flex-1 items-center gap-4 rounded-2xl px-2 py-2.5 transition-colors hover:bg-foreground/[0.035]",
				)}
			>
				{placed && (
					<span aria-hidden className="w-6 shrink-0 text-center font-heading text-[17px] font-bold text-primary tabular-nums">
						{index + 1}
					</span>
				)}
				{style === "spine" ? (
					<span aria-hidden className="h-12 w-2.5 shrink-0 rounded-[3px] bg-primary" style={{ backgroundColor: item.color }} />
				) : style === "banner" ? (
					<Cover wide item={item} className="h-14 w-25 shrink-0 rounded-(--pic,12px) ring-1 ring-foreground/10" />
				) : (
					style !== "minimal" && <Cover item={item} className="h-15 w-10 shrink-0 rounded-(--pic,10px) ring-1 ring-foreground/10" />
				)}
				<span className="min-w-0 flex-1">
					<span className="block truncate text-[14.5px] font-semibold text-foreground">{item.title}</span>
					<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground tabular-nums">
						{[both && item.native, item.unit && unitTag(item.unit.number, mode, item.unit.kind), note].filter(Boolean).join(" · ")}
					</span>
				</span>
				{left > 0 && left <= MAX_PIPS ? (
					<Pips count={left} finale={item.note?.kind === "finale"} />
				) : (
					item.progress !== undefined && (
						<span aria-hidden className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-foreground/12 @max-md:hidden">
							<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${item.progress})` }} />
						</span>
					)
				)}
				{!target && (
					<CaretRightIcon aria-hidden weight="bold" className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover/row:translate-x-0.5" />
				)}
			</Link>
			{target && (
				<button
					type="button"
					aria-disabled={busy}
					title={resumeLabel(item, mode, words.t)}
					aria-label={resumeLabel(item, mode, words.t)}
					onClick={(): void => play(target)}
					className={cn(
						FOCUS_RING,
						"ml-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90",
					)}
				>
					{busy ? (
						<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
					) : (
						<PlayIcon aria-hidden weight="fill" className="size-4" />
					)}
				</button>
			)}
		</Arrive>
	);
}
