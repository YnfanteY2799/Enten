import type { HomeBlockType } from "@/api/Home/index.ts";

/** Grids by what they hold. Sizes follow the section, not the window: the builder shows the same section in half the room. */
export const CARDS = {
	cover: "grid grid-cols-2 gap-x-4 gap-y-6 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-6 @4xl:gap-x-5 @[100rem]:grid-cols-8",
	wide: "grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3 @[100rem]:grid-cols-4",
	ticket: "grid gap-3 @2xl:grid-cols-2 @6xl:grid-cols-3",
} as const;

/** What the rows of a list lie on. */
export const ROW_PAPER = "rounded-[24px] border border-border/60 bg-card/70 px-5 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55";

/** Sections about the unit you are on, shown on wide pictures instead of covers. */
export function isWide(type: HomeBlockType): boolean {
	return type === "continue" || type === "tonight_30";
}
