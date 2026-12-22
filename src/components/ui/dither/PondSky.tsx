import { PARTICLE_COLORS, particlePlan, SEASON_TINT, SKY } from "@/components/ui/cards/ink/utils/sky.ts";
import useDitherCanvas from "./useDitherCanvas.ts";
import { paintSky } from "./ditherSky.ts";
import { paintDrift } from "./drift.ts";
import { paintPond } from "./pond.ts";
import { useRef, type ReactNode } from "react";

import type { InkPhase, InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { ParticleKind } from "@/components/ui/cards/ink/utils/sky.ts";
import type { SkyStage } from "./useSkyStage.ts";

type PondSkyProps = { sky: InkSky; dark: boolean; stage: SkyStage };

/** How much of the haze takes the hour's colour. Low suns stain the sky, the night leaves it to the palette. Same as the Downloads sky. */
const HOUR_SHARE: Record<InkPhase, number> = { dawn: 0.75, day: 0.4, dusk: 0.8, night: 0 };

/** How much of the mist takes the season's colour. */
const SEASON_SHARE = 0.6;

/** The shared plan counts soft shapes on a small card. These are cells on a wide one, so it takes more of them. */
const DENSITY: Record<ParticleKind, number> = { petal: 2, leaf: 1.8, snow: 4, firefly: 1, glint: 1.5 };

/** A gap narrower than this and the sun moves to the right of the card instead. */
const MIN_GAP = 140;

/** Space kept between the light's edge and the columns on either side, so it never touches text. */
const LIGHT_CLEAR = 16;

/** Where the sun or moon stands: in the open sky right of the text, rising on its left and setting on its right. */
function placeLight(sky: InkSky, stage: SkyStage): { x: number; y: number; radius: number } {
	const fraction = sky.sun ?? sky.moon ?? 0.5;
	const low = sky.phase === "dawn" || sky.phase === "dusk";
	const radius = sky.sun === null ? 18 : low ? 30 : 22;
	// No room beside the field (a narrow window): the light keeps to the top right corner, over the field and beside the short live line.
	if (stage.gapTo - stage.quietTo < MIN_GAP) return { x: stage.width - radius - LIGHT_CLEAR * 1.5, y: radius + LIGHT_CLEAR, radius };
	const from = stage.quietTo + radius + LIGHT_CLEAR;
	const to = stage.gapTo - radius - LIGHT_CLEAR;
	return {
		x: from + (to - from) * (0.1 + 0.8 * fraction),
		y: stage.horizon * (0.8 - 0.42 * Math.sin(Math.PI * fraction)),
		radius,
	};
}

/**
 * A hero's sky over a still pond (Search, Sources), printed in the same dither as the Downloads one: the palette's ink with the hour's colour in the haze and the season's
 * in the mist, the sun or moon over the open pond, still water under it, and whatever the season lets fall.
 *
 * Why two canvases: the drift lives right of the text column only (and short of an aside, if there is one), and its painter counts from its own left edge.
 * Trap: the inks are the canvases' own `color`, so a palette or mode change recolours them on the next frame.
 *
 * @example
 * ```tsx
 * <InkCard renderSky={({ sky, dark }) => <PondSky sky={sky} dark={dark} stage={stage} />} />
 * ```
 */
export default function PondSky({ sky, dark, stage }: PondSkyProps): ReactNode {
	// Refs
	const timeRef = useRef<number>(20);
	const driftTimeRef = useRef<number>(0);

	// Constants
	const { cell } = stage;
	const cols = Math.ceil(stage.width / cell);
	const rows = Math.ceil(stage.height / cell);
	const quietTo = Math.round(stage.quietTo / cell);
	const horizon = Math.round(stage.horizon / cell);
	const driftCols = Math.max(0, cols - quietTo);
	/** A chart beside the text (`[data-sky-aside]`): the print goes quiet under it, so its labels read. Stacked under the text, it has no column. */
	const asideFrom = stage.gapTo < stage.width && stage.gapTo > stage.quietTo ? Math.round(stage.gapTo / cell) : null;
	const theme = dark ? "dark" : "light";
	const wash = SKY[theme][sky.phase];
	const { kind, count } = particlePlan(sky.season, sky.phase);

	// Hooks
	const skyRef = useDitherCanvas({
		cols,
		rows,
		fps: 6,
		paint: (image, { canvas, elapsed, rgb }) => {
			const { x, y, radius } = placeLight(sky, stage);
			const ink = rgb(getComputedStyle(canvas).color);
			timeRef.current += elapsed;
			paintSky(image, {
				ink,
				horizon,
				quietTo,
				quietFrom: asideFrom === null ? cols * 2 : asideFrom,
				stars: wash.stars,
				starColor: rgb(wash.star),
				time: timeRef.current,
				tones: dark ? [34, 70] : [26, 52],
				hour: { color: rgb(wash.bottom), share: HOUR_SHARE[sky.phase] },
				season: { color: rgb(SEASON_TINT[theme][sky.season]), share: SEASON_SHARE },
				light: { x: x / cell, y: y / cell, radius: radius / cell, color: rgb(wash.disc), glow: rgb(wash.glow), crescent: sky.sun === null },
			});
			paintPond(image, {
				ink,
				horizon,
				quietTo,
				time: timeRef.current,
				tones: dark ? [30, 62] : [22, 46],
				glitter: { x: x / cell, color: rgb(wash.glow) },
			});
		},
	});
	const driftRef = useDitherCanvas({
		cols: driftCols,
		rows,
		fps: 12,
		paint: (image, { elapsed, rgb }) => {
			driftTimeRef.current += elapsed;
			image.data.fill(0);
			paintDrift(image, {
				kind,
				count: Math.round(count * DENSITY[kind]),
				colors: PARTICLE_COLORS[theme][kind].map(rgb),
				time: driftTimeRef.current,
				quietFrom: asideFrom === null ? driftCols : Math.max(0, asideFrom - quietTo),
				surface: new Float32Array(driftCols).fill(horizon),
				stage: { left: 0, right: driftCols, top: Math.round(horizon * 0.3), zero: horizon, deep: rows },
			});
		},
	});

	return (
		<>
			<canvas ref={skyRef} className="absolute top-0 left-0 text-primary [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			<canvas
				ref={driftRef}
				className="absolute top-0 [image-rendering:pixelated]"
				style={{ left: quietTo * cell, width: driftCols * cell, height: rows * cell }}
			/>
		</>
	);
}
