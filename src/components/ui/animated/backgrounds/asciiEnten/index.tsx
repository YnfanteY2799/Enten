import { startAsciiSharks } from "./utils/startAsciiSharks.ts";
import { useEffect, useRef, type ReactNode } from "react";
import { NEW_SPECIES } from "./utils/species.ts";
import { resolveDecor } from "./utils/pond.ts";
import {
	DEFAULT_ENTEN_KOI,
	DEFAULT_ACCENTS,
	DEFAULT_SPECIES,
	SPECIES_PRESETS,
	VARIANT_PRESETS,
	DEFAULT_GLYPHS,
	DEFAULT_SAFE,
} from "./utils/presets.ts";

import type { LiveValues, SimState } from "./utils/startAsciiSharks.ts";
import type { AsciiSharksProps } from "./utils/types.ts";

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
		sharkCount,
		koiCount,
		schoolCount,
		schoolSize,
		speciesCounts,
		ghostCount,
		entenRadius,
		entenSpeed = 62,
		entenDirection = "cw",
		bladesEgg,
		kanjiEgg,
		fishingEgg,
		onEasterEgg,
		species = DEFAULT_SPECIES,
		gridColor = "rgba(255,255,255,0.055)",
		accentColors = DEFAULT_ACCENTS,
		entenKoi = DEFAULT_ENTEN_KOI,
		safeArea = DEFAULT_SAFE,
		glyphs = DEFAULT_GLYPHS,
		waterIntensity = "low",
		appearOnIdle = false,
		decorations = false,
		accentChance = 0.06,
		background = "#000",
		interactive = false,
		grabbable = true,
		eggEndsOn = "leave",
		transitions = true,
		easterEgg = true,
		minLength = 320,
		maxLength = 520,
		cellHeight = 14,
		water = "calm",
		paused = false,
		cellWidth = 9,
		depth = true,
		speed = 1,
		seed = 7,
		className,
		style,
	} = props;

	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// the fish survive decoration toggles; only counts / sizes / seed rebuild them
	const simRef = useRef<SimState | null>(null);

	// Constants
	const preset = VARIANT_PRESETS[variant] ?? VARIANT_PRESETS.small;
	const enten = variant === "enten";
	const counts = {
		extra: NEW_SPECIES.map((sp) => Math.max(0, Math.round(speciesCounts?.[sp] ?? SPECIES_PRESETS[variant]?.[sp] ?? 0))),
		schoolSize: schoolSize ?? preset.schoolSize,
		schools: schoolCount ?? preset.schoolCount,
		ghosts: ghostCount ?? preset.ghostCount,
		sharks: sharkCount ?? preset.sharkCount,
		entenKoi: enten ? entenKoi : null,
		koi: koiCount ?? preset.koiCount,
		sharkScale: preset.sharkScale,
		enten,
	};

	const countsKey = JSON.stringify(counts);
	const decor = resolveDecor(decorations);
	const decorKey = JSON.stringify({ decor, safe: safeArea, ring: enten ? (entenRadius ?? null) : false });

	const liveValues = {
		speed,
		paused,
		interactive,
		glyphs,
		accentColors,
		accentChance,
		gridColor,
		background,
		depth,
		entenSpeed,
		entenDirection,
		entenRadius,
		appearOnIdle,
		easterEgg,
		// `kanjiEgg` is the deprecated name of `bladesEgg`
		bladesEgg: bladesEgg ?? kanjiEgg,
		fishingEgg,
		grabbable,
		eggEndsOn,
		onEasterEgg,
		variant,
		water,
		waterIntensity,
		transitions,
	};

	const speciesKey = species.join(",");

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

	return (
		<canvas ref={canvasRef} aria-hidden="true" className={className} style={{ display: "block", width: "100%", height: "100%", ...style }} />
	);
}
