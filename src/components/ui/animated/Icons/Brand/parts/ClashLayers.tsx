import { m, type MotionStyle } from "motion/react";
import { memo, useMemo, type ReactNode } from "react";
import { toKatanaTransform, toOrigin, toShardId, toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import LayerSvg from "./LayerSvg.tsx";
import SwordArt, { SwordDrawing } from "./SwordArt.tsx";
import TileClip from "./TileClip.tsx";
import { useMotionState } from "./use-motion-state.ts";
import { createGoldfish, createSparks, createSurge, createTrail, createVortex, GLOW_RING } from "../art/clash.ts";
import type { Point } from "../art/geometry.ts";
import { PALETTE } from "../art/palette.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import { getGoldfishPoint, GOLDFISH, TRAIL_SHARE } from "../enten-icon-break-loop.ts";
import { VIEW_CENTER } from "../enten-icon-motion.ts";
import type { ClashValues, EntenIconValues, LayerMotion } from "../enten-icon-values.ts";

/**
 * The break loop's clash, in two layers mounted only while a clash runs (`values.clash.isActive` flips twice per clash):
 * the back one (the abyss vortex Enten rises from, or Magatsumi's calamity glow) sits between the paper and the koi;
 * the front one (the broken sword's pieces, the goldfish and their trails, the surge, the striker and the sparks) above
 * everything. Every moving piece is its own `<svg>` layer, moved by the compositor without a repaint.
 */

type LayerProps = { ids: EntenIconIds; art: EntenArt; values: EntenIconValues };

/** Kuro (black), Aka (red) and Nishiki (calico) goldfish: body, fin, trail and outline colours (Kuro gets a pale one, or it vanishes into the black koi). */
const GOLDFISH_PAINT = [
	{ name: "kuro", body: PALETTE.sumi, fin: PALETTE.sumiStreak, trail: PALETTE.abyssRim, outline: PALETTE.wrapDiamond, spots: false },
	{ name: "aka", body: PALETTE.vermilion, fin: PALETTE.vermilionLight, trail: PALETTE.vermilion, outline: PALETTE.sumi, spots: false },
	{ name: "nishiki", body: PALETTE.goldfishNishiki, fin: PALETTE.goldfishNishiki, trail: PALETTE.gold, outline: PALETTE.sumi, spots: true },
] as const;
const GOLDFISH_LENGTH = 112;
const GOLDFISH_OUTLINE = 2.2;
const TAIL_OPACITY = 0.82;
const TRAIL = { width: 10, opacity: 0.75 } as const;
const VORTEX = { opacity: 0.85, rimWidth: 2.5 } as const;
const SPARKS = { reach: 210, glyphReach: 260, count: 11, glowWidth: 14, coreWidth: 4.5, glyphCore: 12, seed: 77 } as const;
/** The surge runs the blade line well past both ends of the sword. */
const SURGE = { overshoot: 0.45, amplitude: 30, inkWidth: 38, coreWidth: 13, seed: 31 } as const;

function useClashActive(values: ClashValues): boolean {
	return useMotionState(values.isActive);
}

function layerStyle(motion: LayerMotion, origin: Point): MotionStyle {
	return { x: motion.x, y: motion.y, rotate: motion.rotate, opacity: motion.opacity, transformOrigin: toOrigin(origin) };
}

/** A point in the sword's local frame, on the canvas. */
function toCanvas(art: EntenArt, [x, y]: Point): Point {
	const radians = (art.katanaRotation * Math.PI) / 180;
	const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
	return [art.katanaOrigin[0] + cos * x - sin * y, art.katanaOrigin[1] + sin * x + cos * y];
}

/** Abyss vortex (Enten) or calamity glow (Magatsumi), behind the koi. */
export const ClashBackLayer = memo(function ClashBackLayer({ ids, art, values }: LayerProps): ReactNode {
	const clash = values.clash;
	const isActive = useClashActive(clash);
	const striker = useMotionState(clash.striker);
	const vortex = useMemo(() => createVortex(art.center, art.discRadius, art.isGlyph), [art]);
	if (!isActive) return null;

	const [cx, cy] = art.center;
	const glowId = `${ids.shard}-glow`;
	const isEnten = striker === "enten";
	return (
		<TileClip>
			<LayerSvg style={{ opacity: clash.auraOpacity, scale: clash.auraScale, rotate: clash.auraTurn, transformOrigin: toOrigin(art.center) }}>
				<radialGradient id={glowId} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={art.discRadius * 1.75}>
					<stop offset={GLOW_RING.inner} stopColor={isEnten ? PALETTE.abyss : PALETTE.calamity} stopOpacity={0} />
					<stop offset={GLOW_RING.peak} stopColor={isEnten ? PALETTE.abyss : PALETTE.calamity} stopOpacity={isEnten ? 0.28 : 0.5} />
					<stop offset={0.84} stopColor={isEnten ? PALETTE.abyss : PALETTE.calamityInk} stopOpacity={isEnten ? 0.1 : 0.14} />
					<stop offset={GLOW_RING.outer} stopColor={PALETTE.abyss} stopOpacity={0} />
				</radialGradient>
				<circle cx={cx} cy={cy} r={art.discRadius * 1.75} fill={toUrl(glowId)} />
				{isEnten && (
					<path d={vortex} fill={PALETTE.abyss} fillOpacity={VORTEX.opacity} stroke={PALETTE.abyssRim} strokeWidth={VORTEX.rimWidth} strokeOpacity={0.6} />
				)}
			</LayerSvg>
		</TileClip>
	);
});

/** The broken pieces, the arrival effects, the striker and the sparks, above the koi. */
export const ClashFrontLayer = memo(function ClashFrontLayer({ ids, art, values }: LayerProps): ReactNode {
	const clash = values.clash;
	const isActive = useClashActive(clash);
	const striker = useMotionState(clash.striker);
	const broken = useMotionState(clash.broken);
	if (!isActive) return null;

	const isEnten = striker === "enten";
	return (
		<TileClip>
			{!isEnten && <Surge art={art} values={clash} />}
			{art.shards.map((shard, index) => {
				const motion = clash.pieces[index];
				if (!motion) return null;
				return (
					<LayerSvg key={shard.clip.slice(0, 24)} style={layerStyle(motion, toCanvas(art, shard.center))}>
						<g transform={toKatanaTransform(art)}>
							<g clipPath={toUrl(toShardId(ids, index))}>
								<SwordDrawing ids={ids} art={art} kind={broken} />
							</g>
						</g>
					</LayerSvg>
				);
			})}
			{isEnten && !art.isGlyph && <Goldfish art={art} values={clash} />}
			<LayerSvg style={layerStyle(clash.strikerMotion, art.katanaOrigin)}>
				<SwordArt ids={ids} art={art} kind={striker} />
			</LayerSvg>
			<Sparks art={art} values={clash} gold={isEnten} />
		</TileClip>
	);
});

function Sparks({ art, values, gold }: { art: EntenArt; values: ClashValues; gold: boolean }): ReactNode {
	const reach = art.isGlyph ? SPARKS.glyphReach : SPARKS.reach;
	const rays = useMemo(() => createSparks(art.impact, reach, SPARKS.seed, SPARKS.count), [art, reach]);
	const core = art.isGlyph ? SPARKS.glyphCore : SPARKS.coreWidth;
	return (
		<LayerSvg style={{ scale: values.sparksScale, opacity: values.sparksOpacity, transformOrigin: toOrigin(art.impact) }}>
			<g fill="none" strokeLinecap="round">
				<path d={rays} stroke={gold ? PALETTE.gold : PALETTE.calamity} strokeWidth={core + SPARKS.glowWidth} strokeOpacity={0.45} />
				<path d={rays} stroke={PALETTE.spark} strokeWidth={core} />
			</g>
		</LayerSvg>
	);
}

/** Kuro, Aka and Nishiki spiral in toward the strike, each leaving a trail. */
function Goldfish({ art, values }: { art: EntenArt; values: ClashValues }): ReactNode {
	const trails = useMemo(() => GOLDFISH.map((_, index) => createTrail((s) => getGoldfishPoint(index, s), art.center)), [art]);
	const fish = useMemo(() => GOLDFISH_PAINT.map((paint, index) => createGoldfish([VIEW_CENTER, VIEW_CENTER], GOLDFISH_LENGTH, 500 + index, paint.spots)), []);
	return (
		<>
			<LayerSvg>
				<m.g
					fill="none"
					strokeLinecap="round"
					strokeDasharray={`${TRAIL_SHARE} 2`}
					style={{ strokeDashoffset: values.trailOffset, opacity: values.trailOpacity }}
				>
					{trails.map((d, index) => (
						<path
							key={GOLDFISH_PAINT[index]?.name}
							d={d}
							pathLength={1}
							stroke={GOLDFISH_PAINT[index]?.trail}
							strokeWidth={TRAIL.width}
							strokeOpacity={TRAIL.opacity}
						/>
					))}
				</m.g>
			</LayerSvg>
			{fish.map((shape, index) => {
				const motion = values.fish[index];
				const paint = GOLDFISH_PAINT[index];
				if (!motion || !paint) return null;
				return (
					<LayerSvg key={paint.name} style={layerStyle(motion, [VIEW_CENTER, VIEW_CENTER])}>
						<g stroke={paint.outline} strokeWidth={GOLDFISH_OUTLINE} strokeLinejoin="round">
							<path d={shape.tail} fill={paint.fin} fillOpacity={TAIL_OPACITY} />
							<path d={shape.fins} fill={paint.fin} />
							<path d={shape.body} fill={paint.body} />
						</g>
						{shape.spots && (
							<g>
								<path d={shape.spots} fill={index % 2 === 0 ? PALETTE.vermilion : PALETTE.sumi} />
							</g>
						)}
					</LayerSvg>
				);
			})}
		</>
	);
}

/** Magatsumi's red-and-black surge, crackling down the blade line ahead of the thrust. */
function Surge({ art, values }: { art: EntenArt; values: ClashValues }): ReactNode {
	const d = useMemo(() => {
		const [pommelX, pommelY] = art.pommel;
		const [tipX, tipY] = art.tip;
		const from: Point = [pommelX - (tipX - pommelX) * SURGE.overshoot, pommelY - (tipY - pommelY) * SURGE.overshoot];
		const to: Point = [tipX + (tipX - pommelX) * SURGE.overshoot * 0.4, tipY + (tipY - pommelY) * SURGE.overshoot * 0.4];
		return createSurge(from, to, SURGE.amplitude, SURGE.seed);
	}, [art]);
	return (
		<LayerSvg>
			<m.g
				fill="none"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeDasharray="1 2"
				style={{ strokeDashoffset: values.surgeOffset, opacity: values.surgeOpacity }}
			>
				<path d={d} pathLength={1} stroke={PALETTE.calamityInk} strokeWidth={SURGE.inkWidth} strokeOpacity={0.55} />
				<path d={d} pathLength={1} stroke={PALETTE.calamity} strokeWidth={SURGE.coreWidth} />
			</m.g>
		</LayerSvg>
	);
}
