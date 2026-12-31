import type { NovelPrefs } from "@/stores/settingsStore.ts";

/** How the text stands. All in the size of its letters, but `size`: that is in those of the app, so it grows with the size of the app. */
export type NovelLook = {
	size: number;
	/** Of a line. */
	height: number;
	/** The widest that a column gets. */
	wide: number;
	/** Between two paragraphs. */
	gap: number;
	serif: boolean;
	/** Another one is another layout. */
	key: string;
};

/** What one can pick, in the order in which it is shown. */
export const NOVEL_CHOICES = [
	["size", ["s", "m", "l"]],
	["theme", ["paper", "sepia", "night"]],
	["flow", ["scroll", "pages"]],
	["font", ["sans", "serif"]],
	["spacing", ["close", "normal", "wide"]],
	["width", ["narrow", "normal", "wide"]],
] as const satisfies ReadonlyArray<{ [K in keyof NovelPrefs]: readonly [K, ReadonlyArray<NovelPrefs[K]>] }[keyof NovelPrefs]>;

const SIZES: Record<NovelPrefs["size"], number> = { s: 1, m: 1.125, l: 1.3125 };
const HEIGHTS: Record<NovelPrefs["spacing"], number> = { close: 1.6, normal: 1.8, wide: 2.1 };
const GAPS: Record<NovelPrefs["spacing"], number> = { close: 0.5, normal: 1.1, wide: 1.5 };
const WIDTHS: Record<NovelPrefs["width"], number> = { narrow: 30, normal: 38, wide: 48 };

export function lookOf({ size, spacing, width, font }: NovelPrefs): NovelLook {
	return {
		serif: font === "serif",
		size: SIZES[size],
		height: HEIGHTS[spacing],
		gap: GAPS[spacing],
		wide: WIDTHS[width],
		key: [size, spacing, width, font].join(" "),
	};
}

/** Points of the screen in one letter of the text. */
export function pointsOf({ size }: NovelLook): number {
	return size * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
}

/** The next size, or `null` at the last one. */
export function sizeAfter(size: NovelPrefs["size"], larger: boolean): NovelPrefs["size"] | null {
	const sizes = ["s", "m", "l"] as const;
	return sizes[sizes.indexOf(size) + (larger ? 1 : -1)] ?? null;
}

/**
 * The colours, for the root of the reader. Its parts are made for black, with white on it: `white` is the colour of the letters here and `black`
 * the ground, so all of them take the colours of the page.
 */
export const THEMES: Record<NovelPrefs["theme"], string> = {
	paper:
		"[--color-white:var(--foreground)] [--color-black:var(--background)] [--color-neutral-950:var(--card)] [--color-neutral-900:var(--popover)] [--color-amber-200:#7a4305] [--color-emerald-300:#0b6b4a] dark:[--color-amber-200:#fde68a] dark:[--color-emerald-300:#6ee7b7]",
	sepia:
		"[--foreground:#3b2f22]! [--background:#f1e6d0]! [--card:#f7eeda]! [--popover:#f7eeda]! [--color-white:#3b2f22] [--color-black:#f1e6d0] [--color-neutral-950:#f7eeda] [--color-neutral-900:#f7eeda] [--color-amber-200:#7a4305] [--color-emerald-300:#0b6b4a]",
	night:
		"dark [--foreground:#d9cfc0]! [--background:#14110f]! [--card:#1c1815]! [--popover:#1c1815]! [--color-white:#d9cfc0] [--color-black:#14110f] [--color-neutral-950:#1c1815] [--color-neutral-900:#1c1815]",
};

/** The colours of the app that the parts of the reader use come from here. `undefined`: as the app has them. */
export function paletteOf(theme: NovelPrefs["theme"]): "shu" | undefined {
	return theme === "paper" ? undefined : "shu";
}
