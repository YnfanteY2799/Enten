import { m, useTransform, type MotionValue } from "motion/react";
import type { ReactNode } from "react";
import { TILE_RADIUS, VIEW_SIZE } from "../enten-icon-motion.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import { getAlongBlade, type EntenIconValues } from "../enten-icon-values.ts";
import { toKatanaTransform, toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import { PALETTE } from "../art/palette.ts";

const SCALE_OPACITY = { black: 0.05, red: 0.26 } as const;

/** Fish scales: overlapping rows of small arcs (a tile of 2 × 2 scales, a scale is `size` wide). */
function ScalePattern({ id, size, color, opacity }: { id: string; size: number; color: string; opacity: number }): ReactNode {
	const a = size / 2;
	const arcs = [
		`M0 0A${a} ${a} 0 0 0 ${size} 0`,
		`M${size} 0A${a} ${a} 0 0 0 ${2 * size} 0`,
		`M${a} ${a}A${a} ${a} 0 0 0 ${a + size} ${a}`,
		`M${-a} ${a}A${a} ${a} 0 0 0 ${a} ${a}`,
		`M${a + size} ${a}A${a} ${a} 0 0 0 ${a + 2 * size} ${a}`,
	];
	return (
		<pattern id={id} patternUnits="userSpaceOnUse" width={2 * size} height={size}>
			<path d={arcs.join("")} fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={size * 0.07} strokeLinecap="round" />
		</pattern>
	);
}

/** Ragged-edge displacement: makes the wipe, draw and ripple edges look brushed instead of geometric. */
const BRUSH = { baseFrequency: 0.035, octaves: 3, seed: 7, displacement: 34 } as const;

/**
 * Pigment texture: fractal noise turned into a colour whose alpha follows the noise, so ink pools and dries unevenly
 * like the brushed originals. Only used in the paper and koi layers, which are rasterised once (the koi are then only
 * rotated by the compositor), so the filters do not run per frame. `feTurbulence` + `feColorMatrix` render the same in WebKit.
 */
const INK_TEXTURE = { baseFrequency: 0.055, octaves: 4, seed: 11, alphaGain: 2.4, alphaOffset: -0.95 } as const;
const RED_TEXTURE = { baseFrequency: 0.045, octaves: 3, seed: 5, alphaGain: 2.4, alphaOffset: -0.95 } as const;
/** Pulp in the washi: broader, softer blotches (the paper layer never repaints either). */
const PAPER_TEXTURE = { baseFrequency: 0.04, octaves: 4, seed: 3, alphaGain: 2.2, alphaOffset: -0.9 } as const;
type TextureSpec = typeof INK_TEXTURE | typeof RED_TEXTURE | typeof PAPER_TEXTURE;

function PigmentFilter({ id, color, spec }: { id: string; color: string; spec: TextureSpec }): ReactNode {
	// The noise only supplies the alpha (RGB are zeroed); the colour is a flood clipped to that alpha. Doing it this way
	// instead of baking the colour into the matrix lets `color` be a CSS variable, so the texture changes with the theme.
	const alphaOnly = `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${spec.alphaGain} 0 0 0 ${spec.alphaOffset}`;
	return (
		<filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
			<feTurbulence type="fractalNoise" baseFrequency={spec.baseFrequency} numOctaves={spec.octaves} seed={spec.seed} />
			<feColorMatrix type="matrix" values={alphaOnly} result="alpha" />
			<feFlood style={{ floodColor: color }} />
			<feComposite in2="alpha" operator="in" />
		</filter>
	);
}

/** The wipe stroke is a circle through the koi disc, thick enough to cover it, started at 12 o'clock. */
const WIPE_MASK = { radiusPadding: 4, widthPadding: 8, startRotation: -90 } as const;

/** The draw stroke runs pommel → tip, starting/ending a little beyond the katana so the ends are fully revealed. */
const DRAW_MASK = { overhang: 40, width: 300 } as const;

/** Soft round glint: opaque centre fading to transparent. */
const GLINT_STOPS = [
	{ offset: 0, opacity: 1 },
	{ offset: 0.45, opacity: 0.55 },
	{ offset: 1, opacity: 0 },
] as const;

/** Slash flash fades in from the pommel and stays bright toward the tip. */
const FLASH_STOPS = [
	{ offset: 0, opacity: 0 },
	{ offset: 0.3, opacity: 0.9 },
	{ offset: 1, opacity: 1 },
] as const;

/**
 * Dash pattern that draws the first `progress` of a path (the path has `pathLength={1}`).
 * The gap is longer than the path so the dash never repeats. Motion's own `pathLength` style uses a gap of
 * `1 - progress`, which leaves a stray sliver at the seam on large renders.
 */
function useDrawDash(progress: MotionValue<number>): MotionValue<string> {
	return useTransform(progress, (value) => `${value} 1`);
}

/** Flat vermilion until near the rim, then darker. Offsets are fractions of the disc radius. */
const RED_WASH_STOPS = [
	{ offset: 0, color: PALETTE.vermilion },
	{ offset: 0.955, color: PALETTE.vermilion },
	{ offset: 0.99, color: PALETTE.vermilionEdge },
	{ offset: 1, color: PALETTE.vermilionEdge },
] as const;

type EntenIconDefsProps = {
	ids: EntenIconIds;
	art: EntenArt;
	values: EntenIconValues;
	/** Canvas units the draw mask starts before the pommel, so a sword sliding in from behind is not cut off (scenic intro). */
	drawLead?: number;
};

/** Clip, filter, masks and gradients shared by the layers. The two animated masks read their progress from `values`. */
export default function EntenIconDefs({ ids, art, values, drawLead = 0 }: EntenIconDefsProps): ReactNode {
	const [centerX, centerY] = art.center;
	const [pommelX, pommelY] = art.pommel;
	const [tipX, tipY] = art.tip;
	const wipeDash = useDrawDash(values.wipe);
	const drawDash = useDrawDash(values.draw);
	// The draw line starts `overhang` (diagonally) before the pommel, plus `drawLead` further back along the blade.
	const [alongX, alongY] = getAlongBlade(art.katanaRotation);

	return (
		<defs>
			<clipPath id={ids.tile}>
				<rect width={VIEW_SIZE} height={VIEW_SIZE} rx={TILE_RADIUS} />
			</clipPath>

			<filter id={ids.brush} filterUnits="userSpaceOnUse" x={0} y={0} width={VIEW_SIZE} height={VIEW_SIZE}>
				<feTurbulence type="fractalNoise" baseFrequency={BRUSH.baseFrequency} numOctaves={BRUSH.octaves} seed={BRUSH.seed} />
				<feDisplacementMap in="SourceGraphic" scale={BRUSH.displacement} xChannelSelector="R" yChannelSelector="G" />
			</filter>

			<mask id={ids.wipe} maskUnits="userSpaceOnUse" x={0} y={0} width={VIEW_SIZE} height={VIEW_SIZE}>
				<m.circle
					cx={centerX}
					cy={centerY}
					r={art.halfSize / 2 + WIPE_MASK.radiusPadding}
					fill="none"
					stroke="#fff"
					strokeWidth={art.halfSize + WIPE_MASK.widthPadding}
					transform={`rotate(${WIPE_MASK.startRotation} ${centerX} ${centerY})`}
					filter={toUrl(ids.brush)}
					pathLength={1}
					style={{ strokeDasharray: wipeDash }}
				/>
			</mask>

			<mask id={ids.draw} maskUnits="userSpaceOnUse" x={0} y={0} width={VIEW_SIZE} height={VIEW_SIZE}>
				<m.line
					x1={pommelX + DRAW_MASK.overhang - alongX * drawLead}
					y1={pommelY - DRAW_MASK.overhang - alongY * drawLead}
					x2={tipX - DRAW_MASK.overhang}
					y2={tipY + DRAW_MASK.overhang}
					stroke="#fff"
					strokeWidth={DRAW_MASK.width}
					pathLength={1}
					style={{ strokeDasharray: drawDash }}
				/>
			</mask>

			{/* The glint only shows where the blade is. Same transform as the sword itself. */}
			<clipPath id={ids.blade}>
				<path d={art.blade} transform={toKatanaTransform(art)} />
			</clipPath>

			<PigmentFilter id={ids.inkTexture} color={PALETTE.sumiStreak} spec={INK_TEXTURE} />
			<PigmentFilter id={ids.redTexture} color={PALETTE.vermilionStreak} spec={RED_TEXTURE} />
			<PigmentFilter id={ids.paperTexture} color={PALETTE.paperDark} spec={PAPER_TEXTURE} />

			{/* Mottling stays inside its half. In the koi's own frame, so the clips spin with it. */}
			<clipPath id={ids.blackClip}>
				<path d={art.koi.blackHalf} />
			</clipPath>
			<clipPath id={ids.discClip}>
				<path d={art.koi.disc} />
			</clipPath>

			{/* Scale hints: rows of small arcs, one pattern per koi (drawn in the koi's own frame). */}
			<ScalePattern id={ids.scaleBlack} size={art.koi.detail.scaleSize} color={PALETTE.washi} opacity={SCALE_OPACITY.black} />
			<ScalePattern id={ids.scaleRed} size={art.koi.detail.scaleSize} color={PALETTE.vermilionStreak} opacity={SCALE_OPACITY.red} />

			{/* Vermilion wash that pools darker at the rim, like watercolour drying at its edge. In the koi's own frame. */}
			<radialGradient id={ids.redWash} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={art.discRadius}>
				{RED_WASH_STOPS.map(({ offset, color }) => (
					<stop key={offset} offset={offset} stopColor={color} />
				))}
			</radialGradient>

			{/* Soft blotches (paper pulp, pigment mottling): a colour fading to clear, scaled per blob. */}
			{[
				{ id: ids.cloudLight, color: PALETTE.paperLight },
				{ id: ids.cloudDark, color: PALETTE.paperDark },
				{ id: ids.inkCloud, color: PALETTE.sumiStreak },
				{ id: ids.redCloudDark, color: PALETTE.vermilionStreak },
				{ id: ids.redCloudLight, color: PALETTE.vermilionLight },
			].map(({ id, color }) => (
				<radialGradient key={id} id={id}>
					<stop offset={0} stopColor={color} stopOpacity={1} />
					<stop offset={1} stopColor={color} stopOpacity={0} />
				</radialGradient>
			))}

			{/* The `lg` click's halo: a wash that pools in a band near the circle's edge, in sumi (ink) or indigo (print). */}
			{[
				{ id: ids.bleedInk, color: PALETTE.ringInk },
				{ id: ids.bleedIndigo, color: PALETTE.keyblock },
			].map(({ id, color }) => (
				<radialGradient key={id} id={id}>
					<stop offset={0} stopColor={color} stopOpacity={0} />
					<stop offset={0.72} stopColor={color} stopOpacity={0} />
					<stop offset={0.9} stopColor={color} stopOpacity={1} />
					<stop offset={1} stopColor={color} stopOpacity={0} />
				</radialGradient>
			))}

			<radialGradient id={ids.glint}>
				{GLINT_STOPS.map(({ offset, opacity }) => (
					<stop key={offset} offset={offset} stopColor="#fff" stopOpacity={opacity} />
				))}
			</radialGradient>

			<linearGradient id={ids.flash} gradientUnits="userSpaceOnUse" x1={pommelX} y1={pommelY} x2={tipX} y2={tipY}>
				{FLASH_STOPS.map(({ offset, opacity }) => (
					<stop key={offset} offset={offset} stopColor="#fff" stopOpacity={opacity} />
				))}
			</linearGradient>
		</defs>
	);
}
