import { buildCounts, DEFAULT_ACCENTS, DEFAULT_ENTEN_KOI, DEFAULT_GLYPHS, DEFAULT_SAFE, DEFAULT_SPECIES, STAGE_DECOR } from "./utils/presets.ts";
import { startAsciiSharks, type LiveValues, type SimState } from "./utils/startAsciiSharks.ts";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useProgressiveStage } from "./utils/useProgressiveStage.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { resolveDecor } from "./utils/pond/pond.ts";

import type { AsciiBackdrop, AsciiSharksProps, ProgressiveStage } from "./utils/types.ts";

const CANVAS_STYLE: CSSProperties = { display: "block", width: "100%", height: "100%" };

/** Radial scrims — strength / shape keyed by `backdrop`. */
const BACKDROP_CLASS: Record<AsciiBackdrop, string> = {
	sm: "bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.5)_0%,rgba(0,0,0,0.22)_45%,rgba(0,0,0,0.08)_78%)]",
	md: "bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.72)_0%,rgba(0,0,0,0.4)_42%,rgba(0,0,0,0.16)_78%)]",
	xl: "bg-[radial-gradient(ellipse_at_50%_42%,rgba(0,0,0,0.42)_0%,rgba(0,0,0,0.72)_48%,rgba(0,0,0,0.92)_100%)]",
};

/**
 * <AsciiSharks /> — fish swimming under a monospace grid, with an optional pond.
 *
 * Each frame the fish (and pond decorations) are drawn as smooth vector shapes
 * into small offscreen "fields" with 2×2 samples per grid cell. Reading those
 * back gives, per cell, how much is covered and where inside the cell (alpha),
 * how lit it is (red), what it is (green: species / koi variety, or decor
 * kind) and a flag (blue: fin, koi pattern colour, white flower).
 * The visible canvas then paints every cell as a tinted tile with a shuffling
 * glyph, picks edge punctuation by which part of the cell is covered, leaves
 * fading dots where a fish just was, and sparse dashes for far-away sharks.
 * Tiles are written into a 1-px-per-cell image and scaled up in one draw, and
 * glyphs are blitted from a pre-rendered atlas, so the per-frame cost stays low.
 *
 * Layering, back to front: ghost sharks → rocks / ripples → fish (deepest
 * first) → reeds, lily pads and flowers (fish swim under the pads) → bubbles.
 *
 * Trap: live props (speed, paused, colors, entenSpeed, …) are read through a ref and never restart the sim.
 * Count, size, species and seed changes rebuild the fish.
 *
 * @example
 * ```tsx
 * <AsciiSharks variant="enten" entenKoi={["aka", "kohaku"]} />
 * ```
 */
export default function AsciiSharks(props: AsciiSharksProps): ReactNode {
	// Props
	const {
		variant = "small",
		entenRadius,
		entenSpeed = 62,
		entenDirection = "cw",
		bladesEgg,
		kanjiEgg,
		fishingEgg,
		smallEgg,
		progressive,
		renewable,
		onEasterEgg,
		species = DEFAULT_SPECIES,
		gridColor = "rgba(255,255,255,0.055)",
		accentColors = DEFAULT_ACCENTS,
		entenKoi = DEFAULT_ENTEN_KOI,
		safeArea = DEFAULT_SAFE,
		glyphs = DEFAULT_GLYPHS,
		waterIntensity = "low",
		appearOnIdle = false,
		decorations,
		accentChance = 0.06,
		background,
		backgroundLight,
		appColors = true,
		colorScheme = "auto",
		interactive = false,
		grabbable = true,
		eggEndsOn = "leave",
		introAnimation = true,
		transitions = true,
		easterEgg = true,
		minLength = 320,
		maxLength = 520,
		cellHeight = 14,
		water = "calm",
		paused = false,
		fps,
		cellWidth = 9,
		depth = true,
		speed = 1,
		seed = 7,
		backdrop,
		className,
		style,
	} = props;

	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);
	// the fish survive decoration toggles; only counts / sizes / seed rebuild them
	const simRef = useRef<SimState | null>(null);

	// Hooks
	const { isProgressive, prog, stage, shown, advance } = useProgressiveStage(variant, progressive);

	// Constants
	const enten = shown === "enten";
	const countsKey = JSON.stringify(buildCounts(shown, props, entenKoi));
	const decorKey = JSON.stringify({
		decor: resolveDecor(decorations ?? (isProgressive ? STAGE_DECOR[shown] : false)),
		safe: safeArea,
		ring: enten ? (entenRadius ?? null) : false,
	});
	const speciesKey = species.join(",");
	const liveValues = {
		speed,
		paused,
		interactive,
		glyphs,
		accentColors,
		accentChance,
		gridColor,
		background,
		backgroundLight,
		colorScheme,
		appColors,
		depth,
		entenSpeed,
		entenDirection,
		entenRadius,
		appearOnIdle,
		easterEgg,
		// `kanjiEgg` is the deprecated name of `bladesEgg`
		bladesEgg: bladesEgg ?? kanjiEgg,
		fishingEgg,
		smallEgg,
		progress: isProgressive
			? {
					stage,
					idleMs: prog.stageIdleMs,
					loop: prog.loop,
					resetOnActivity: prog.resetOnActivity,
					advance: (to?: ProgressiveStage): void => advance(to, stage),
				}
			: undefined,
		renewable,
		grabbable,
		eggEndsOn,
		introAnimation,
		onEasterEgg,
		variant: shown,
		water,
		waterIntensity,
		transitions,
		fps,
	};

	// Dependant Hooks
	// live-tunable values are read through a ref so prop changes don't restart the sim
	const live = useRef<LiveValues>(liveValues);

	// Functions
	function syncLiveValues(): void {
		live.current = liveValues;
	}

	function runSim(): (() => void) | undefined {
		const canvas = canvasRef.current;
		if (!canvas) return;
		return startAsciiSharks({ canvas, live, simRef, countsKey, decorKey, speciesKey, cellWidth, cellHeight, minLength, maxLength, seed });
	}

	// Effects
	// committed renders only; declared before the sim effect so it sees fresh values on first run
	useEffect(syncLiveValues);

	useEffect(runSim, [countsKey, decorKey, cellWidth, cellHeight, minLength, maxLength, speciesKey, seed]);

	// bare canvas when there is no scrim — keeps size-via-parent call sites unchanged
	if (!backdrop) {
		return <canvas ref={canvasRef} className={className} style={{ ...CANVAS_STYLE, ...style }} />;
	}

	return (
		<div className={cn("relative", className)} style={style}>
			<canvas ref={canvasRef} className="absolute inset-0 size-full" style={CANVAS_STYLE} />
			<div aria-hidden className={cn("pointer-events-none absolute inset-0", BACKDROP_CLASS[backdrop])} />
		</div>
	);
}
