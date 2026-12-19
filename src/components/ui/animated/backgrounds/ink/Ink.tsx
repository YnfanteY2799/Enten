import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { mountInk, type InkColor, type InkHandle, type InkRuntimeConfig } from "./sim.ts";
import { PAINTING_IDS, type PaintingId } from "./paintings/index.ts";
import { mountStill } from "./paintings/still.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";

export type { InkColor, InkHandle, PaintingId };

const DEFAULT_BACKDROP: InkColor = [0.04, 0.035, 0.03];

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
	/**
	 * Screens the ink paints, in order, looping. Pass `[]` for the plain dye field.
	 * @default ["autumn-leaves", "plum-blossoms", "mount-fuji", "cypress-trees"]
	 */
	paintings?: ReadonlyArray<PaintingId>;
	/** Seconds per painting: it draws in over the first ~45% (max 10 s), holds, then the next paints over it. @default 20 */
	paintEvery?: number;
	/** Hold the current painting. The fluid and pointer keep working. @default false */
	paused?: boolean;
	/** How strongly the pointer re-wets, drags and tints a painting, 0..1. @default 0.6 */
	paintingInk?: number;
	/**
	 * Darkening laid over the paintings so copy above them stays readable, 0..1. `0` turns it off.
	 * Only applies while paintings are showing; the plain dye field is untouched.
	 * @default 0.42
	 */
	backdrop?: number;
	/** Colour of the backdrop, an RGB triple in 0..1. @default [0.04, 0.035, 0.03] */
	backdropColor?: InkColor;
	/** Called when a painting starts drawing in, with its id and its index in `paintings`. */
	onPaintingChange?: (id: PaintingId, index: number) => void;
	className?: string;
	/** How the old painting gives way to the next: currents flood it, or a Splash-style spiral wash erases it. @default "flood" */
	transition?: "flood" | "erase";
	/** Seconds after mount before the first painting starts. The Splash waits 30 s of idle. @default 0 */
	paintDelay?: number;
	/**
	 * Seconds of cursor movement over a painting before it is washed away with a clean animation.
	 * Afterwards the Ink is plain again for `paintDelay` seconds (`paintEvery` if that is 0), then the next painting in the rotation draws. `0` disables it.
	 * @default 7
	 */
	clearAfterMove?: number;
	/** Imperative handle for scripted strokes: `splat`, `drawTo`, `lift`, `clear`, `destroy`. */
	ref?: Ref<InkHandle | null>;
};

/**
 * Fluid dye the pointer paints. The same fluid also paints a gallery of Japanese screens, one every `paintEvery` seconds:
 * a brush replays planned strokes into the dye, so the paint bleeds, swirls and dries with the flow.
 * The canvas fills its parent — give the parent a height. Reduced motion shows the first painting as a still.
 * Pointer hits are read on `window`, and the canvas ignores hits, so overlaid copy doesn't punch holes in a stroke.
 *
 * @example
 * ```tsx
 * <div className="h-[520px] bg-black">
 *   <Ink paintings={["plum-blossoms", "cypress-trees"]} paintEvery={20} />
 * </div>
 * ```
 */
export default function Ink(props: InkProps): ReactNode {
	// Props
	const {
		colors = DEFAULT_COLORS,
		ambientEvery = 2.6,
		burstOnMount = true,
		dissipation = 1.1,
		interactive = true,
		paintings = PAINTING_IDS,
		paintEvery = 20,
		paused = false,
		paintingInk = 0.6,
		backdrop = 0.42,
		backdropColor = DEFAULT_BACKDROP,
		onPaintingChange,
		className,
		transition = "flood",
		paintDelay = 0,
		clearAfterMove = 7,
		ref,
	} = props;

	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const handleRef = useRef<InkHandle | null>(null);
	const configRef = useRef<InkRuntimeConfig>({
		colors: DEFAULT_COLORS,
		ambientEvery,
		burstOnMount,
		dissipation,
		interactive,
		paintings,
		paintEvery,
		paused,
		paintingInk,
		backdrop,
		backdropColor,
		transition,
		paintDelay,
		clearAfterMove,
		onPaintingChange,
	});

	// Hooks
	const reduceMotion = Boolean(useReducedMotion());

	// Functions
	function attachInk(): (() => void) | undefined {
		const canvas = canvasRef.current;
		if (!canvas) return;
		if (reduceMotion) {
			handleRef.current = null;
			return mountStill(
				canvas,
				() => configRef.current.paintings[0],
				() => ({ strength: configRef.current.backdrop, color: configRef.current.backdropColor }),
			);
		}
		const mounted = mountInk(canvas, () => configRef.current);
		handleRef.current = mounted;
		return () => {
			mounted?.dispose();
			handleRef.current = null;
		};
	}

	// Effects
	// No deps: `colors` and `paintings` are usually inline arrays, and the sim reads the ref each frame.
	useLayoutEffect(() => {
		configRef.current = {
			colors: colors.length > 0 ? colors : DEFAULT_COLORS,
			ambientEvery,
			burstOnMount,
			dissipation,
			interactive,
			paintings,
			paintEvery,
			paused,
			paintingInk,
			backdrop,
			backdropColor,
			transition,
			paintDelay,
			clearAfterMove,
			onPaintingChange,
		};
	});

	useEffect(attachInk, [reduceMotion]);

	useImperativeHandle(ref, () => ({
		lift: (): void => handleRef.current?.lift(),
		clear: (): void => handleRef.current?.clear(),
		splat: (x, y, color, opts): void => handleRef.current?.splat(x, y, color, opts),
		drawTo: (x, y, color): void => handleRef.current?.drawTo(x, y, color),
		destroy: (): void => handleRef.current?.destroy(),
	}));

	// A canvas keeps the first context it hands out, so the still (2D) and the sim (WebGL2) each get their own element.
	return <canvas key={reduceMotion ? "still" : "ink"} ref={canvasRef} aria-hidden className={cn("pointer-events-none block h-full w-full", className)} />;
}
