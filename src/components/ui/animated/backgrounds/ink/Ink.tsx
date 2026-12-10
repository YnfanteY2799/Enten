import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { mountInk, type InkColor, type InkRuntimeConfig } from "./sim.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";

export type { InkColor };

const DEFAULT_COLORS: ReadonlyArray<InkColor> = [
	[0.2, 0.5, 1],
	[0.85, 0.93, 1],
	[0.36, 0.22, 0.95],
];

export type InkProps = {
	/** RGB triples in 0..1, cycled once per stroke. */
	colors?: ReadonlyArray<InkColor>;
	/** Seconds between ambient splats while the pointer is idle. `0` disables them. @default 2.6 */
	ambientEvery?: number;
	/** Drop a cluster of splats when the canvas mounts. @default true */
	burstOnMount?: boolean;
	/** How fast dye fades. Higher fades faster. @default 1.1 */
	dissipation?: number;
	/** Paint from window pointer events, so copy on top doesn't leave holes. @default true */
	interactive?: boolean;
	className?: string;
};

/**
 * Fluid dye the pointer paints. Ambient splats keep the field moving while idle.
 * The canvas fills its parent — give the parent a height. Reduced motion leaves it blank.
 * Pointer hits are read on `window`, and the canvas ignores hits, so overlaid copy doesn't punch holes in a stroke.
 *
 * @example
 * ```tsx
 * <div className="h-[520px] bg-black">
 *   <Ink colors={[[0.2, 0.5, 1], [0.85, 0.93, 1], [0.36, 0.22, 0.95]]} />
 * </div>
 * ```
 */
export default function Ink(props: InkProps): ReactNode {
	// Props
	const { colors = DEFAULT_COLORS, ambientEvery = 2.6, burstOnMount = true, dissipation = 1.1, interactive = true, className } = props;

	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const configRef = useRef<InkRuntimeConfig>({ colors: DEFAULT_COLORS, ambientEvery, burstOnMount, dissipation, interactive });

	// Hooks
	const reduceMotion = Boolean(useReducedMotion());

	// Functions
	function attachInk(): (() => void) | undefined {
		const canvas = canvasRef.current;
		if (!canvas || reduceMotion) return;
		return mountInk(canvas, () => configRef.current);
	}

	// Effects
	// No deps: `colors` is usually an inline array, and the sim reads the ref each frame.
	useLayoutEffect(() => {
		configRef.current = {
			colors: colors.length > 0 ? colors : DEFAULT_COLORS,
			ambientEvery,
			burstOnMount,
			dissipation,
			interactive,
		};
	});

	useEffect(attachInk, [reduceMotion]);

	return <canvas ref={canvasRef} aria-hidden className={cn("pointer-events-none block h-full w-full", className)} />;
}
