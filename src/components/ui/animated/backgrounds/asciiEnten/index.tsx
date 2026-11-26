import { DEFAULT_ACCENTS, DEFAULT_ENTEN_KOI, DEFAULT_GLYPHS, DEFAULT_SAFE, SPECIES_PRESETS, VARIANT_PRESETS } from "./utils/presets.ts";
import { startAsciiSharks } from "./utils/startAsciiSharks.ts";
import { useEffect, useRef, type ReactNode } from "react";
import { NEW_SPECIES } from "./utils/species.ts";
import { resolveDecor } from "./utils/pond.ts";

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
		entenKoi = DEFAULT_ENTEN_KOI,
		appearOnIdle = false,
		easterEgg = true,
		kanjiEgg,
		onEasterEgg,
		water = "calm",
		decorations = false,
		safeArea = DEFAULT_SAFE,
		cellWidth = 9,
		cellHeight = 14,
		speed = 1,
		minLength = 320,
		maxLength = 520,
		species = ["hammerhead", "hammerhead", "reef", "leopard", "reef"],
		glyphs = DEFAULT_GLYPHS,
		accentColors = DEFAULT_ACCENTS,
		accentChance = 0.06,
		depth = true,
		gridColor = "rgba(255,255,255,0.055)",
		background = "#000",
		interactive = false,
		paused = false,
		waterIntensity = "low",
		transitions = true,
		seed = 7,
		className,
		style,
	} = props;

	const canvasRef = useRef<HTMLCanvasElement>(null);
	const preset = VARIANT_PRESETS[variant] ?? VARIANT_PRESETS.small;
	const enten = variant === "enten";
	const counts = {
		sharks: sharkCount ?? preset.sharkCount,
		koi: koiCount ?? preset.koiCount,
		schools: schoolCount ?? preset.schoolCount,
		schoolSize: schoolSize ?? preset.schoolSize,
		ghosts: ghostCount ?? preset.ghostCount,
		sharkScale: preset.sharkScale,
		extra: NEW_SPECIES.map((sp) => Math.max(0, Math.round(speciesCounts?.[sp] ?? SPECIES_PRESETS[variant]?.[sp] ?? 0))),
		enten,
		entenKoi: enten ? entenKoi : null,
	};
	const countsKey = JSON.stringify(counts);
	const decor = resolveDecor(decorations);
	const decorKey = JSON.stringify({ decor, safe: safeArea, ring: enten ? (entenRadius ?? null) : false });
	// live-tunable values are read through a ref so prop changes don't restart the sim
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
		kanjiEgg,
		onEasterEgg,
		variant,
		water,
		waterIntensity,
		transitions,
	};
	const live = useRef<LiveValues>(liveValues);
	const speciesKey = species.join(",");
	// the fish survive decoration toggles; only counts / sizes / seed rebuild them
	const simRef = useRef<SimState | null>(null);

	// committed renders only; declared before the sim effect so it sees fresh values on first run
	useEffect(() => {
		live.current = liveValues;
	});

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		return startAsciiSharks({ canvas, live, simRef, countsKey, decorKey, speciesKey, cellWidth, cellHeight, minLength, maxLength, seed });
	}, [countsKey, decorKey, cellWidth, cellHeight, minLength, maxLength, speciesKey, seed]);

	return (
		<canvas ref={canvasRef} aria-hidden="true" className={className} style={{ display: "block", width: "100%", height: "100%", ...style }} />
	);
}
