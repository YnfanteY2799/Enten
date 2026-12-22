import { PARTICLE_COLORS, particlePlan, SEASON_TINT, SKY } from "@/components/ui/cards/ink/utils/sky.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintSky } from "@/components/ui/dither/ditherSky.ts";
import { quietColumn } from "../utils/useHeroStage.ts";
import { useRef, type ReactNode, type RefObject } from "react";

import type { InkPhase, InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { ParticleKind } from "@/components/ui/cards/ink/utils/sky.ts";
import type { HeroStage } from "../utils/useHeroStage.ts";

/** What the river needs to know about the sky over it. */
export type RiverWeather = {
	/** The sun or moon, for the glitter: a column in card pixels, and a CSS colour. */
	light: { x: number; color: string };
	/** What the season sets adrift. */
	drift: { kind: ParticleKind; count: number; colors: ReadonlyArray<string> };
};

type RiverSkyProps = {
	sky: InkSky;
	dark: boolean;
	stage: HeroStage;
	/** Written on every frame, read by the river. */
	weatherRef: RefObject<RiverWeather | null>;
};

/** How much of the haze takes the hour's colour. Low suns stain the sky, the night leaves it to the palette. */
const HOUR_SHARE: Record<InkPhase, number> = { dawn: 0.75, day: 0.4, dusk: 0.8, night: 0 };

/** How much of the mist takes the season's colour. */
const SEASON_SHARE = 0.6;

/** The shared plan counts soft shapes on a small card. These are cells on a wide one, so it takes more of them. */
const DENSITY: Record<ParticleKind, number> = { petal: 2, leaf: 1.8, snow: 4, firefly: 1, glint: 1.5 };

/** Where the sun or moon stands. It rises at "a minute ago", crosses the plot and sets at "now", so it never shines behind the numbers. */
function placeLight(sky: InkSky, stage: HeroStage): { x: number; y: number; radius: number } {
	const fraction = sky.sun ?? sky.moon ?? 0.5;
	const low = sky.phase === "dawn" || sky.phase === "dusk";
	return {
		x: stage.left + (stage.right - stage.left) * (0.1 + 0.74 * fraction),
		y: stage.zero * (0.74 - 0.4 * Math.sin(Math.PI * fraction)),
		radius: sky.sun === null ? 20 : low ? 34 : 24,
	};
}

/**
 * The sky over the river, printed in three inks: the palette's, the hour's in the haze and the season's in the mist. The sun or moon stands in it.
 *
 * Trap: the ink is the canvas's own `color`, so a palette or mode change recolours it on the next frame.
 *
 * @example
 * ```tsx
 * <RiverSky stage={stage} sky={sky} dark weatherRef={weatherRef} />
 * ```
 */
export default function RiverSky({ sky, dark, stage, weatherRef }: RiverSkyProps): ReactNode {
	// Refs
	const timeRef = useRef<number>(20);

	// Constants
	const { cell } = stage;
	const cols = Math.ceil(stage.width / cell);
	const rows = Math.ceil(stage.deep / cell);
	const theme = dark ? "dark" : "light";
	const wash = SKY[theme][sky.phase];
	const { kind, count } = particlePlan(sky.season, sky.phase);

	// Hooks
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 6,
		paint: (image, { canvas, elapsed, rgb }) => {
			const { x, y, radius } = placeLight(sky, stage);
			timeRef.current += elapsed;
			weatherRef.current = {
				light: { x, color: wash.glow },
				drift: { kind, count: Math.round(count * DENSITY[kind]), colors: PARTICLE_COLORS[theme][kind] },
			};
			paintSky(image, {
				stars: wash.stars,
				starColor: rgb(wash.star),
				quietFrom: quietColumn(stage),
				time: timeRef.current,
				tones: dark ? [34, 70] : [26, 52],
				horizon: Math.round(stage.zero / cell),
				ink: rgb(getComputedStyle(canvas).color),
				hour: { color: rgb(wash.bottom), share: HOUR_SHARE[sky.phase] },
				season: { color: rgb(SEASON_TINT[theme][sky.season]), share: SEASON_SHARE },
				light: { x: x / cell, y: y / cell, radius: radius / cell, color: rgb(wash.disc), glow: rgb(wash.glow), crescent: sky.sun === null },
			});
		},
	});

	return (
		<canvas ref={canvasRef} className="absolute top-0 left-0 text-primary [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
	);
}
