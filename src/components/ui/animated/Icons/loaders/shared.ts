import { EASE_IN_OUT } from "@/utils/consts/ease.ts";

/** Props handed to a lazy-loaded variant after `Loader` applies defaults. */
export type PartProps = {
	/** Square size in px (already defaulted by `Loader`). */
	size: number;
	/** Seconds per cycle (already defaulted by `Loader`). */
	speed: number;
	/** Effective reduced-motion flag (`reduceMotion` prop or system preference). */
	reduce: boolean;
	/** Rings only — which dashed ring uses the primary color. */
	accentRing?: "inner" | "outer";
};

/** Reduced motion: calm opacity pulse, no transforms. */
export const REDUCED = { animate: { opacity: [1, 0.4, 1] }, transition: { duration: 1.4, ease: EASE_IN_OUT, repeat: Infinity } };

/** All public loader looks. Ascii-* share one lazy chunk; every other name is its own chunk. */
export type LoaderVariant =
	| "spinner"
	| "rings"
	| "dots"
	| "bars"
	| "dot-matrix"
	| "dither"
	| "ascii"
	| "ascii-line"
	| "ascii-braille"
	| "ascii-blocks"
	| "ascii-bounce"
	| "morph"
	| "comet"
	| "scramble"
	| "metaballs"
	| "newton"
	| "helix"
	| "percent";

/** Ordered catalog for labs / selects — keep in sync with `LoaderVariant`. */
export const LOADER_VARIANTS = [
	"spinner",
	"rings",
	"dots",
	"bars",
	"dot-matrix",
	"dither",
	"ascii",
	"ascii-line",
	"ascii-braille",
	"ascii-blocks",
	"ascii-bounce",
	"morph",
	"comet",
	"scramble",
	"metaballs",
	"newton",
	"helix",
	"percent",
] as const satisfies ReadonlyArray<LoaderVariant>;

export type LoaderProps = {
	/** Which animation to render. Required — no default variant. */
	variant: LoaderVariant;
	/** Base square size in px. Everything scales from this. */
	size?: number;
	/** Seconds per animation cycle. */
	speed?: number;
	/** When set, overrides `prefers-reduced-motion` (labs / forced preview). */
	reduceMotion?: boolean;
	/** Rings only — which dashed ring uses the primary color. */
	accentRing?: "inner" | "outer";
	/** Accessible label announced to screen readers. */
	label?: string;
	className?: string;
};
