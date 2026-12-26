import { createContext, use } from "react";

import { isWidget } from "./catalog.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { HomeDesign } from "@/stores/settingsStore.ts";

/*
 * How the whole of Home looks. The content is the same in each: a design is only the header, the titles, and what the sections lie on.
 *
 * What a design changes in markup reads `useHomeDesign`. What it only restyles is a class with `in-data-[design=…]:`, and pictures take
 * their corners from `--pic`. Both work wherever `data-design`, `DESIGN_ROOT` and the provider are: on Home and in the live preview, and never beside it.
 *
 * To add one: its name here, in `HomeDesign` (Rust, `settings.schema.json`, `settingsStore`), a line in each table below, a case in
 * `HomeTitle` and `HomeSectionTitle`, its drawing in `DesignPicks`, and `home.design.*` in both locales.
 */

export const DESIGNS: ReadonlyArray<HomeDesign> = ["original", "bento", "magazine"];

const Design = createContext<HomeDesign>("original");

export const HomeDesignProvider = Design.Provider;

/** The design of the Home around this. Outside one, the original. */
export function useHomeDesign(): HomeDesign {
	return use(Design);
}

/**
 * Which of the numbered sections of the page this is, from 1: those with a title of their own. Not a CSS counter, which does not get past a
 * container and is not counted again when a section leaves.
 */
export function partOf(block: HomeBlock, onPage: ReadonlyArray<HomeBlock>): number {
	return onPage.filter((one) => one.type !== "hero" && !isWidget(one.type)).indexOf(block) + 1;
}

/** `data-design` of the page. The original has none: `in-data-[design]:` is for the others. */
export function marker(design: HomeDesign): HomeDesign | undefined {
	return design === "original" ? undefined : design;
}

/** Beside `data-design`, on what holds the header and the board: the corners of its pictures. */
export const DESIGN_ROOT: Record<HomeDesign, string> = {
	original: "",
	bento: "[--pic:14px]",
	magazine: "[--pic:2px]",
};

/** From the header to the board, and between the board and what is under it. */
export const DESIGN_FLOW: Record<HomeDesign, string> = {
	original: "gap-11",
	bento: "gap-6",
	magazine: "gap-14",
};

/** The room between two sections, in pixels: beside each other and under each other. The board's own gaps, for the preview to draw in. */
export const GAPS: Record<HomeDesign, { across: number; down: number }> = {
	original: { across: 28, down: 44 },
	bento: { across: 12, down: 12 },
	magazine: { across: 44, down: 56 },
};

/** A lacquer tray: darker than what lies in it, with a rim that catches the light. */
const TRAY =
	"gap-3 rounded-[34px] bg-[color-mix(in_oklab,var(--primary)_16%,color-mix(in_oklab,var(--foreground)_12%,var(--background)))] p-3 ring-1 ring-foreground/15 shadow-[inset_0_2px_6px_rgb(0_0_0/0.28),inset_0_-1px_0_rgb(255_255_255/0.12)]";

/** The board of each design. Its gaps are `GAPS`. */
export const BOARDS: Record<HomeDesign, string> = {
	original: "gap-x-7 gap-y-11",
	bento: TRAY,
	magazine: "gap-x-11 gap-y-14",
};

/** What a section lies on. */
export const SECTION_PAPER: Record<HomeDesign, string> = {
	original: "gap-4",
	bento: "h-full gap-4 rounded-[24px] bg-card p-5 shadow-[0_1px_3px_rgb(0_0_0/0.22)]",
	magazine: "gap-5",
};
