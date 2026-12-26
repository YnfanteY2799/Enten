import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlockType, HomeCard } from "@/api/Home/index.ts";

/** Grids by what they hold. Sizes follow the section, not the window: the builder shows the same section in half the room. */
export const CARDS = {
	cover: "grid grid-cols-2 gap-x-4 gap-y-6 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-6 @4xl:gap-x-5 @[100rem]:grid-cols-8",
	wide: "grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3 @[100rem]:grid-cols-4",
	info: "grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3",
	minimal: "grid grid-cols-2 gap-x-6 gap-y-7 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5",
	ticket: "grid gap-3 @2xl:grid-cols-2 @6xl:grid-cols-3",
} as const;

/** The room a card takes: most styles are a cover with its name under it, and *drift* is a banner. */
export function shapeOf(card: HomeCard): "poster" | "spine" | "banner" | "info" | "minimal" {
	if (card === "drift") return "banner";
	return card === "spine" || card === "banner" || card === "info" || card === "minimal" ? card : "poster";
}

/** The grid of each shape a series can have. */
export const SERIES_GRID = { poster: CARDS.cover, banner: CARDS.wide, info: CARDS.info, minimal: CARDS.minimal } as const;

/** How wide a card of each style is in a row that scrolls. */
export const CAROUSEL_CARD = {
	poster: "w-[clamp(9rem,17cqw,12rem)] shrink-0",
	banner: "max-w-128 min-w-[min(18rem,82%)] flex-1",
	info: "w-[min(24rem,88%)] shrink-0",
	minimal: "w-[clamp(10rem,20cqw,14rem)] shrink-0",
} as const;

/** What the rows of a list lie on: paper of their own, unless the design of the page has laid the section on some already, or rules it. */
export const ROW_PAPER =
	"rounded-(--pic,24px) border border-border/60 bg-card/70 px-5 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55 in-data-[design]:border-0 in-data-[design]:bg-transparent dark:in-data-[design]:bg-transparent in-data-[design]:px-0 in-data-[design]:shadow-none";

/** What the lines of the compact layout lie on: down one column, then the other. */
export const COMPACT_PAPER = cn(ROW_PAPER, "m-0 list-none py-2.5 @3xl:columns-2 @3xl:gap-x-12");

/** The white border of an instant photo. It is paper in either theme, so what is written on it is always dark. */
export const PHOTO_PAPER = "rounded-[3px] bg-[#faf8f2] text-[#26221c] shadow-[0_14px_26px_-16px_rgb(0_0_0/0.6)] ring-1 ring-black/10";

/** The arrows of a widget you turn. */
export const STEP_BUTTON = cn(
	FOCUS_RING,
	"grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-30",
);

/** The one button of a section with nothing to show. */
export const EMPTY_ACTION = cn(
	FOCUS_RING,
	"inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border bg-background/60 px-4 text-[13px] font-medium transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-60",
);

/** Sections about the unit you are on, shown on wide pictures instead of covers. */
export function isWide(type: HomeBlockType): boolean {
	return type === "continue" || type === "tonight_30";
}
