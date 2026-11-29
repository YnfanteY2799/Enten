import { lazy, memo, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import { REDUCED, type PartProps, type LoaderProps, type LoaderVariant } from "./shared.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers";

import type { AsciiKind } from "./variants/ascii.tsx";

const ASCII_KINDS = new Set<LoaderVariant>(["ascii", "ascii-line", "ascii-braille", "ascii-blocks", "ascii-bounce"]);

const AsciiVariant = lazy(() => import("./variants/ascii.tsx"));

const VARIANT_COMPONENTS: Partial<Record<LoaderVariant, LazyExoticComponent<ComponentType<PartProps>>>> = {
	"dot-matrix": lazy(() => import("./variants/dot-matrix.tsx")),
	metaballs: lazy(() => import("./variants/metaballs.tsx")),
	scramble: lazy(() => import("./variants/scramble.tsx")),
	spinner: lazy(() => import("./variants/spinner.tsx")),
	percent: lazy(() => import("./variants/percent.tsx")),
	dither: lazy(() => import("./variants/dither.tsx")),
	newton: lazy(() => import("./variants/newton.tsx")),
	rings: lazy(() => import("./variants/rings.tsx")),
	morph: lazy(() => import("./variants/morph.tsx")),
	comet: lazy(() => import("./variants/comet.tsx")),
	helix: lazy(() => import("./variants/helix.tsx")),
	dots: lazy(() => import("./variants/dots.tsx")),
	bars: lazy(() => import("./variants/bars.tsx")),
};

function VariantView({ variant, size, speed, reduce, accentRing }: PartProps & { variant: LoaderVariant }): ReactNode {
	if (ASCII_KINDS.has(variant)) return <AsciiVariant kind={variant as AsciiKind} size={size} speed={speed} reduce={reduce} />;
	const Variant = VARIANT_COMPONENTS[variant];
	return Variant ? <Variant size={size} speed={speed} reduce={reduce} accentRing={accentRing} /> : null;
}

function LoaderFallback({ size }: { size: number }): ReactNode {
	return (
		<m.span
			aria-hidden
			animate={REDUCED.animate}
			transition={REDUCED.transition}
			className="rounded-full bg-current"
			style={{ width: size * 0.35, height: size * 0.35 }}
		/>
	);
}

/**
 * Status loader with a required `variant`.
 * Each non-ascii variant is `React.lazy`'d — importing one look does not ship the others.
 * Renders `role="status"`; pass `label` for context ("Saving", etc.).
 *
 * @example
 * ```tsx
 * <Loader variant="spinner" size={24} label="Saving" />
 * ```
 */
export default memo(function Loader(props: LoaderProps): ReactNode {
	// Props
	const { variant, size = 32, speed = 1, reduceMotion, accentRing, label = "Loading", className } = props;

	// Hooks
	const prefersReduced = Boolean(useReducedMotion());

	// Constants
	const reduce = reduceMotion ?? prefersReduced;

	return (
		<span role="status" aria-label={label} className={cn("inline-flex items-center justify-center text-foreground", className)}>
			<Suspense fallback={<LoaderFallback size={size} />}>
				<VariantView variant={variant} size={size} speed={speed} reduce={reduce} accentRing={accentRing} />
			</Suspense>
		</span>
	);
});
