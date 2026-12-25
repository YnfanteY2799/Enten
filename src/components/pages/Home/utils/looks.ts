import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlockType } from "@/api/Home/index.ts";

/** Grids by what they hold. Sizes follow the section, not the window: the builder shows the same section in half the room. */
export const CARDS = {
	cover: "grid grid-cols-2 gap-x-4 gap-y-6 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-6 @4xl:gap-x-5 @[100rem]:grid-cols-8",
	wide: "grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3 @[100rem]:grid-cols-4",
	ticket: "grid gap-3 @2xl:grid-cols-2 @6xl:grid-cols-3",
} as const;

/** What the rows of a list lie on. */
export const ROW_PAPER = "rounded-[24px] border border-border/60 bg-card/70 px-5 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55";

/** What the lines of the compact layout lie on: down one column, then the other. */
export const COMPACT_PAPER = cn(ROW_PAPER, "m-0 list-none py-2.5 @3xl:columns-2 @3xl:gap-x-12");

/** The one button of a section with nothing to show. */
export const EMPTY_ACTION = cn(
	FOCUS_RING,
	"inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border bg-background/60 px-4 text-[13px] font-medium transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-60",
);

/** Sections about the unit you are on, shown on wide pictures instead of covers. */
export function isWide(type: HomeBlockType): boolean {
	return type === "continue" || type === "tonight_30";
}
