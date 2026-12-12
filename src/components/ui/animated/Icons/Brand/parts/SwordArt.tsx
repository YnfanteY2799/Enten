import { memo, type ReactNode } from "react";
import { toKatanaTransform, toShardId, toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import type { SwordKind } from "../art/blade-shape.ts";
import type { EntenBladeArt } from "../art/enten-blade.ts";
import type { MagatsumiArt } from "../art/magatsumi.ts";
import { TSUBA_SQUASH } from "../art/magatsumi.ts";
import { PALETTE } from "../art/palette.ts";
import { useVariant } from "./variant-context.ts";

const DIAMOND_OPACITY = 0.92;
/** Ink halo around each tsuba (drawn under its fill, so only the outer half shows). */
const TSUBA_HALO = 5;
const ENGRAVING = { width: 1.4, opacity: 0.7 } as const;
const RELIEF_SHADOW = { offset: 1.6, opacity: 0.85 } as const;
const SAMEGAWA_OPACITY = 0.35;
/** The tsuba's openings are shaded dark (the shadow through the pierced plate) so they read as holes, not as eyes. */
const OPENING_SHADE = 0.82;
/** The blade's silhouette line: a fine ink line (v6.9 drew a 4–5 unit brush outline), heavier in the glyph and in print. */
const BLADE_OUTLINE = { ink: 1.8, inkGlyph: 4.5, print: 3.4, printGlyph: 6 } as const;
/** The nioi: a soft white haze along the hamon boundary, faked with two wide translucent strokes (no blur filter). */
const NIOI = [
	{ width: 13, opacity: 0.07 },
	{ width: 8, opacity: 0.1 },
	{ width: 4, opacity: 0.18 },
] as const;
const FITTING_LINE = { ink: 1.6, print: 2.6 } as const;
/** Keylines of the print look, by part. */
const KEYLINE = { hamon: 1.5, ridge: 1.3, tsuba: 3.2, glyph: 5 } as const;

type SwordProps = { ids: EntenIconIds; art: EntenArt };
type WrapArt = { tsuka: string; cords: string; cordWidth: number; diamonds: string };

/** The handle: dark wrap, the crossing cords with a thin highlight so they read as twisted cord, and the sharkskin diamonds between them. */
function Wrap({ sword, isPrint }: { sword: WrapArt; isPrint: boolean }): ReactNode {
	return (
		<>
			<path d={sword.tsuka} fill={isPrint ? PALETTE.printTsuka : PALETTE.tsuka} />
			<path d={sword.cords} fill="none" stroke={isPrint ? PALETTE.printTsuka : PALETTE.ito} strokeWidth={sword.cordWidth} strokeLinecap="butt" />
			{!isPrint && (
				<path d={sword.cords} fill="none" stroke={PALETTE.itoHighlight} strokeWidth={sword.cordWidth * 0.28} strokeLinecap="butt" strokeOpacity={0.9} />
			)}
			<path d={sword.diamonds} fill={isPrint ? PALETTE.foam : PALETTE.wrapDiamond} fillOpacity={DIAMOND_OPACITY} />
			{isPrint && <path d={sword.tsuka} fill="none" stroke={PALETTE.keyblock} strokeWidth={FITTING_LINE.print} strokeLinejoin="round" />}
		</>
	);
}

/** Steel line work shared by both blades: ridge, yokote, highlight streaks, the back line and the silhouette. */
type BladePaint = { ridge: string; yokote: string; highlight: string; mune: string; outline: string; outlineWidth: number };

function BladeLines({
	sword,
	paint,
	isGlyph,
	isPrint,
}: {
	sword: MagatsumiArt | EntenBladeArt;
	paint: BladePaint;
	isGlyph: boolean;
	isPrint: boolean;
}): ReactNode {
	const { lines } = sword;
	return (
		<>
			{!isPrint && <path d={lines.highlight} fill={paint.highlight} fillOpacity={0.9} />}
			{!isPrint && lines.glow && <path d={lines.glow} fill={paint.highlight} fillOpacity={0.35} />}
			{!isGlyph && (
				<path
					d={lines.ridge}
					fill="none"
					stroke={paint.ridge}
					strokeWidth={isPrint ? KEYLINE.ridge : 1.1}
					strokeOpacity={isPrint ? 1 : 0.85}
					strokeLinecap="round"
				/>
			)}
			{!isGlyph && (
				<path d={lines.yokote} fill="none" stroke={paint.yokote} strokeWidth={isPrint ? KEYLINE.ridge : 1.1} strokeOpacity={0.85} strokeLinecap="round" />
			)}
			<path d={sword.blade} fill="none" stroke={paint.outline} strokeWidth={paint.outlineWidth} strokeLinejoin="round" />
			{!isPrint && <path d={lines.mune} fill={paint.mune} />}
		</>
	);
}

function outlineWidth(isGlyph: boolean, isPrint: boolean): number {
	if (isPrint) return isGlyph ? BLADE_OUTLINE.printGlyph : BLADE_OUTLINE.print;
	return isGlyph ? BLADE_OUTLINE.inkGlyph : BLADE_OUTLINE.ink;
}

function HamonNioi({ line, stroke }: { line: string; stroke: string }): ReactNode {
	return NIOI.map(({ width, opacity }) => (
		<path key={width} d={line} fill="none" stroke={stroke} strokeWidth={width} strokeOpacity={opacity} strokeLinejoin="round" />
	));
}

type MagatsumiBladeLook = {
	bladeFill: string;
	jiFill: string;
	hamonBand: string;
	hamonStroke: string;
	hamonWidth: number;
	hamonOpacity: number;
	paint: BladePaint;
};

/** Print vs ink colours for Magatsumi's steel and hamon (plain helper — not a React function). */
function magatsumiBladeLook(isPrint: boolean, isGlyph: boolean, ids: EntenIconIds): MagatsumiBladeLook {
	const keyline = isPrint ? PALETTE.keyblock : PALETTE.sumi;
	const paint: BladePaint = {
		ridge: isPrint ? PALETTE.keyblock : PALETTE.steelLight,
		yokote: isPrint ? PALETTE.keyblock : PALETTE.hamonEdge,
		highlight: PALETTE.steelLight,
		mune: PALETTE.mune,
		outline: keyline,
		outlineWidth: outlineWidth(isGlyph, isPrint),
	};
	if (isPrint) {
		return {
			bladeFill: PALETTE.printSteel,
			jiFill: PALETTE.printSteelShade,
			hamonBand: PALETTE.foam,
			hamonStroke: PALETTE.keyblock,
			hamonWidth: KEYLINE.hamon,
			hamonOpacity: 1,
			paint,
		};
	}
	return {
		bladeFill: toUrl(ids.steel),
		jiFill: PALETTE.steelJi,
		hamonBand: PALETTE.hamonFrost,
		hamonStroke: PALETTE.hamonEdge,
		hamonWidth: 1,
		hamonOpacity: 0.6,
		paint,
	};
}

type MagatsumiMountLook = {
	silver: string;
	keyline: string;
	engravingStroke: string;
	gold: string;
	goldEngraving: string;
	openingFill: string;
	tsubaStrokeWidth: number;
	habakiStroke: string;
	habakiStrokeWidth: number;
	fitting: { stroke: string; strokeWidth: number; strokeLinejoin: "round"; paintOrder: "stroke" };
	engraving: { fill: "none"; strokeWidth: number; strokeOpacity: number; strokeLinecap: "round" };
};

function magatsumiMountLook(isPrint: boolean, isGlyph: boolean, ids: EntenIconIds): MagatsumiMountLook {
	const keyline = isPrint ? PALETTE.keyblock : PALETTE.sumi;
	const engraving = { fill: "none" as const, strokeWidth: ENGRAVING.width, strokeOpacity: ENGRAVING.opacity, strokeLinecap: "round" as const };
	const fitting = {
		stroke: keyline,
		strokeWidth: isPrint ? FITTING_LINE.print : FITTING_LINE.ink,
		strokeLinejoin: "round" as const,
		paintOrder: "stroke" as const,
	};
	if (isPrint) {
		return {
			silver: PALETTE.printSilver,
			keyline,
			engravingStroke: PALETTE.keyblock,
			gold: PALETTE.printGold,
			goldEngraving: PALETTE.keyblock,
			openingFill: PALETTE.keyblock,
			tsubaStrokeWidth: (isGlyph ? KEYLINE.glyph : KEYLINE.tsuba) * 2,
			habakiStroke: PALETTE.keyblock,
			habakiStrokeWidth: FITTING_LINE.print,
			fitting,
			engraving,
		};
	}
	return {
		silver: toUrl(ids.silver),
		keyline,
		engravingStroke: PALETTE.silverDeep,
		gold: toUrl(ids.gold),
		goldEngraving: PALETTE.goldDeep,
		openingFill: PALETTE.tsuka,
		tsubaStrokeWidth: TSUBA_HALO,
		habakiStroke: PALETTE.silverDeep,
		habakiStrokeWidth: 1.2,
		fitting,
		engraving,
	};
}

function MagatsumiBlade({
	ids,
	sword,
	isGlyph,
	isPrint,
}: {
	ids: EntenIconIds;
	sword: MagatsumiArt;
	isGlyph: boolean;
	isPrint: boolean;
}): ReactNode {
	const look = magatsumiBladeLook(isPrint, isGlyph, ids);
	return (
		<>
			<path d={sword.blade} fill={look.bladeFill} />
			<path d={sword.shinogiJi} fill={look.jiFill} />
			{!isPrint && sword.hamonLine && <HamonNioi line={sword.hamonLine} stroke={PALETTE.nioi} />}
			<path d={sword.hamonBand} fill={look.hamonBand} />
			{sword.hamonLine && (
				<path
					d={sword.hamonLine}
					fill="none"
					stroke={look.hamonStroke}
					strokeWidth={look.hamonWidth}
					strokeOpacity={look.hamonOpacity}
					strokeLinejoin="round"
				/>
			)}
			<BladeLines sword={sword} paint={look.paint} isGlyph={isGlyph} isPrint={isPrint} />
		</>
	);
}

function MagatsumiMounts({
	ids,
	sword,
	isGlyph,
	isPrint,
}: {
	ids: EntenIconIds;
	sword: MagatsumiArt;
	isGlyph: boolean;
	isPrint: boolean;
}): ReactNode {
	const look = magatsumiMountLook(isPrint, isGlyph, ids);
	return (
		<>
			<Wrap sword={sword} isPrint={isPrint} />
			<path d={sword.kashira} fill={look.silver} {...look.fitting} />
			{sword.kashiraLines && <path d={sword.kashiraLines} stroke={look.engravingStroke} {...look.engraving} />}
			<path d={sword.fuchi} fill={look.silver} {...look.fitting} />
			{sword.fuchiLine && <path d={sword.fuchiLine} stroke={look.engravingStroke} {...look.engraving} />}
			{sword.tsubaOpenings && <path d={sword.tsubaOpenings} fill={look.openingFill} fillOpacity={OPENING_SHADE} />}
			<path d={sword.tsuba} fill={look.gold} stroke={look.keyline} strokeWidth={look.tsubaStrokeWidth} strokeLinejoin="round" paintOrder="stroke" />
			{sword.tsubaGrooves && <path d={sword.tsubaGrooves} stroke={look.goldEngraving} {...look.engraving} />}
			<path d={sword.habaki} fill={look.silver} stroke={look.habakiStroke} strokeWidth={look.habakiStrokeWidth} />
			{sword.habakiLines && <path d={sword.habakiLines} stroke={look.engravingStroke} {...look.engraving} />}
		</>
	);
}

/** Magatsumi in its own frame: steel with a frosted hamon, silver habaki, gold chrysanthemum tsuba, black tsuka, silver kashira. */
function Magatsumi({ ids, sword, isGlyph }: { ids: EntenIconIds; sword: MagatsumiArt; isGlyph: boolean }): ReactNode {
	const isPrint = useVariant() === "ukiyoe";
	return (
		<>
			<MagatsumiBlade ids={ids} sword={sword} isGlyph={isGlyph} isPrint={isPrint} />
			<MagatsumiMounts ids={ids} sword={sword} isGlyph={isGlyph} isPrint={isPrint} />
		</>
	);
}

type EntenBladeLook = {
	bladeFill: string;
	jiFill: string;
	hamonBand: string;
	hamonStroke: string;
	hamonWidth: number;
	hamonOpacity: number;
	paint: BladePaint;
};

function entenBladeLook(isPrint: boolean, isGlyph: boolean, ids: EntenIconIds): EntenBladeLook {
	const keyline = isPrint ? PALETTE.keyblock : PALETTE.sumi;
	const paint: BladePaint = {
		ridge: isPrint ? PALETTE.keyblock : PALETTE.entenSheen,
		yokote: isPrint ? PALETTE.foam : PALETTE.entenHamonMist,
		highlight: PALETTE.entenSpecular,
		mune: PALETTE.sumi,
		outline: keyline,
		outlineWidth: outlineWidth(isGlyph, isPrint),
	};
	if (isPrint) {
		return {
			bladeFill: PALETTE.printEnten,
			jiFill: PALETTE.printEntenShade,
			hamonBand: PALETTE.foam,
			hamonStroke: PALETTE.keyblock,
			hamonWidth: KEYLINE.hamon,
			hamonOpacity: 1,
			paint,
		};
	}
	return {
		bladeFill: toUrl(ids.entenSteel),
		jiFill: PALETTE.entenJi,
		hamonBand: PALETTE.entenHamon,
		hamonStroke: PALETTE.entenHamonMist,
		hamonWidth: 1.4,
		hamonOpacity: 0.5,
		paint,
	};
}

type EntenMountLook = {
	brass: string;
	keyline: string;
	engravingStroke: string;
	tsubaFill: string;
	tsubaStrokeWidth: number;
	rimStroke: string;
	reliefFill: string;
	reliefStroke: string;
	reliefStrokeWidth: number;
	eyeFill: string;
	habakiFill: string;
	habakiStroke: string;
	habakiStrokeWidth: number;
	fitting: { stroke: string; strokeWidth: number; strokeLinejoin: "round"; paintOrder: "stroke" };
	engraving: { fill: "none"; strokeWidth: number; strokeOpacity: number };
};

function entenMountLook(isPrint: boolean, isGlyph: boolean, ids: EntenIconIds): EntenMountLook {
	const keyline = isPrint ? PALETTE.keyblock : PALETTE.sumi;
	const engraving = { fill: "none" as const, strokeWidth: ENGRAVING.width, strokeOpacity: ENGRAVING.opacity };
	const fitting = {
		stroke: keyline,
		strokeWidth: isPrint ? FITTING_LINE.print : FITTING_LINE.ink,
		strokeLinejoin: "round" as const,
		paintOrder: "stroke" as const,
	};
	if (isPrint) {
		return {
			brass: PALETTE.printGold,
			keyline,
			engravingStroke: PALETTE.keyblock,
			tsubaFill: PALETTE.printBronze,
			tsubaStrokeWidth: (isGlyph ? KEYLINE.glyph : KEYLINE.tsuba) * 2,
			rimStroke: PALETTE.keyblock,
			reliefFill: PALETTE.printGold,
			reliefStroke: PALETTE.keyblock,
			reliefStrokeWidth: 1.4,
			eyeFill: PALETTE.keyblock,
			habakiFill: PALETTE.printGold,
			habakiStroke: PALETTE.keyblock,
			habakiStrokeWidth: FITTING_LINE.print,
			fitting,
			engraving,
		};
	}
	return {
		brass: PALETTE.brass,
		keyline,
		engravingStroke: PALETTE.bronzeDeep,
		tsubaFill: toUrl(ids.bronze),
		tsubaStrokeWidth: TSUBA_HALO,
		rimStroke: PALETTE.bronzeDeep,
		reliefFill: PALETTE.bronzeLight,
		reliefStroke: "none",
		reliefStrokeWidth: 0,
		eyeFill: PALETTE.bronzeDeep,
		habakiFill: toUrl(ids.gold),
		habakiStroke: PALETTE.goldDeep,
		habakiStrokeWidth: 1.2,
		fitting,
		engraving,
	};
}

function EntenBlade({
	ids,
	sword,
	isGlyph,
	isPrint,
}: {
	ids: EntenIconIds;
	sword: EntenBladeArt;
	isGlyph: boolean;
	isPrint: boolean;
}): ReactNode {
	const look = entenBladeLook(isPrint, isGlyph, ids);
	return (
		<>
			<path
				d={sword.blade}
				fill={look.bladeFill}
				stroke={PALETTE.entenRim}
				strokeWidth={RIM_WIDTH}
				style={{ strokeOpacity: PALETTE.entenRimOpacity }}
			/>
			<path d={sword.shinogiJi} fill={look.jiFill} />
			{!isPrint && sword.sheen && <path d={sword.sheen} fill={PALETTE.entenSheen} fillOpacity={SHEEN_OPACITY} />}
			{!isPrint && sword.hamonLine && <HamonNioi line={sword.hamonLine} stroke={PALETTE.entenHamon} />}
			<path d={sword.hamonBand} fill={look.hamonBand} />
			{sword.hamonLine && (
				<path
					d={sword.hamonLine}
					fill="none"
					stroke={look.hamonStroke}
					strokeWidth={look.hamonWidth}
					strokeOpacity={look.hamonOpacity}
					strokeLinejoin="round"
				/>
			)}
			<BladeLines sword={sword} paint={look.paint} isGlyph={isGlyph} isPrint={isPrint} />
		</>
	);
}

function EntenMounts({
	ids,
	sword,
	isGlyph,
	isPrint,
}: {
	ids: EntenIconIds;
	sword: EntenBladeArt;
	isGlyph: boolean;
	isPrint: boolean;
}): ReactNode {
	const look = entenMountLook(isPrint, isGlyph, ids);
	return (
		<>
			<Wrap sword={sword} isPrint={isPrint} />
			{!isPrint && sword.samegawa && <path d={sword.samegawa} fill={PALETTE.silverDeep} fillOpacity={SAMEGAWA_OPACITY} />}
			<path d={sword.kashira} fill={look.brass} {...look.fitting} />
			{sword.kashiraLine && <path d={sword.kashiraLine} stroke={look.engravingStroke} {...look.engraving} />}
			<path d={sword.fuchi} fill={look.brass} {...look.fitting} />
			{sword.fuchiLine && <path d={sword.fuchiLine} stroke={look.engravingStroke} {...look.engraving} />}
			<path d={sword.tsuba} fill={look.tsubaFill} stroke={look.keyline} strokeWidth={look.tsubaStrokeWidth} strokeLinejoin="round" paintOrder="stroke" />
			<path d={sword.tsubaRim} fill="none" stroke={look.rimStroke} strokeWidth={ENGRAVING.width * 1.4} strokeOpacity={0.8} />
			{!isPrint && (
				<g transform={`translate(${RELIEF_SHADOW.offset} ${RELIEF_SHADOW.offset})`}>
					<path d={sword.tsubaRelief} fill={PALETTE.bronzeDeep} fillOpacity={RELIEF_SHADOW.opacity} />
				</g>
			)}
			<path d={sword.tsubaRelief} fill={look.reliefFill} stroke={look.reliefStroke} strokeWidth={look.reliefStrokeWidth} />
			<path d={sword.tsubaEye} fill={look.eyeFill} />
			<path d={sword.habaki} fill={look.habakiFill} stroke={look.habakiStroke} strokeWidth={look.habakiStrokeWidth} />
		</>
	);
}

/** Enten in its own frame: black steel with a lacquer sheen and a white gunome hamon, gold habaki, bronze goldfish tsuba, black ito, brass kashira. */
function Enten({ ids, sword, isGlyph }: { ids: EntenIconIds; sword: EntenBladeArt; isGlyph: boolean }): ReactNode {
	const isPrint = useVariant() === "ukiyoe";
	return (
		<>
			<EntenBlade ids={ids} sword={sword} isGlyph={isGlyph} isPrint={isPrint} />
			<EntenMounts ids={ids} sword={sword} isGlyph={isGlyph} isPrint={isPrint} />
		</>
	);
}

/** At night a pale rim keeps Enten's black blade on the dark tile; the lacquer sheen is a broad soft band. */
const RIM_WIDTH = 3;
const SHEEN_OPACITY = 0.5;

/** One sword in its own frame (tsuba at the origin, tip along +x). */
export const SwordDrawing = memo(function SwordDrawing({ ids, art, kind }: SwordProps & { kind: SwordKind }): ReactNode {
	return kind === "enten" ? (
		<Enten ids={ids} sword={art.swords.enten} isGlyph={art.isGlyph} />
	) : (
		<Magatsumi ids={ids} sword={art.swords.magatsumi} isGlyph={art.isGlyph} />
	);
});

/** One sword placed in its slot on the canvas. */
export default memo(function SwordArt({ ids, art, kind }: SwordProps & { kind: SwordKind }): ReactNode {
	return (
		<g transform={toKatanaTransform(art)}>
			<SwordDrawing ids={ids} art={art} kind={kind} />
		</g>
	);
});

/**
 * The hira (the wide face below the ridge): mid steel just under the ridge, brightening toward the edge. The shinogi-ji
 * above the ridge is a separate, darker flat, so the blade reads two-tone like polished steel.
 */
const STEEL_STOPS = [
	{ offset: 0, color: PALETTE.steelDark },
	{ offset: 0.36, color: PALETTE.steel },
	{ offset: 0.7, color: PALETTE.steelLight },
	{ offset: 1, color: PALETTE.steelLight },
] as const;
/** Polished black lacquer: a lifted band just under the ridge, deep black toward the hamon. */
const ENTEN_STEEL_STOPS = [
	{ offset: 0, color: PALETTE.entenSteel },
	{ offset: 0.38, color: PALETTE.entenLacquer },
	{ offset: 0.62, color: PALETTE.entenSteel },
	{ offset: 1, color: PALETTE.entenSteel },
] as const;
const GOLD_STOPS = [
	{ offset: 0, color: PALETTE.goldLight },
	{ offset: 0.5, color: PALETTE.gold },
	{ offset: 1, color: PALETTE.goldDeep },
] as const;
const BRONZE_STOPS = [
	{ offset: 0, color: PALETTE.bronze },
	{ offset: 0.6, color: PALETTE.bronze },
	{ offset: 1, color: PALETTE.bronzeDeep },
] as const;
const SILVER_STOPS = [
	{ offset: 0, color: PALETTE.silverLight },
	{ offset: 0.55, color: PALETTE.silver },
	{ offset: 1, color: PALETTE.silverDeep },
] as const;

/** Polished metal catches the light up-left of centre (in the sword frame). */
const METAL_HIGHLIGHT = { x: -0.15, y: -0.45, reach: 1.35 } as const;

/** The swords' gradients and the shard clips (both in the sword frame). Rendered once inside the icon's `<defs>`. */
export function SwordDefs({ ids, art }: SwordProps): ReactNode {
	const half = art.bladeHalfWidth;
	const metal = (id: string, radius: number, stops: ReadonlyArray<{ offset: number; color: string }>) => (
		<radialGradient
			id={id}
			gradientUnits="userSpaceOnUse"
			cx={METAL_HIGHLIGHT.x * radius * TSUBA_SQUASH}
			cy={METAL_HIGHLIGHT.y * radius}
			r={METAL_HIGHLIGHT.reach * radius}
		>
			{stops.map(({ offset, color }) => (
				<stop key={offset} offset={offset} stopColor={color} />
			))}
		</radialGradient>
	);
	const across = (id: string, stops: ReadonlyArray<{ offset: number; color: string }>, spread = 1) => (
		<linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={-half * spread} x2={0} y2={half * spread}>
			{stops.map(({ offset, color }) => (
				<stop key={offset} offset={offset} stopColor={color} />
			))}
		</linearGradient>
	);

	return (
		<>
			{/* Blade sheen across its width (sword frame: −y = spine, +y = edge). */}
			{across(ids.steel, STEEL_STOPS)}
			{across(ids.entenSteel, ENTEN_STEEL_STOPS)}
			{across(ids.silver, SILVER_STOPS, 1.3)}
			{metal(ids.gold, art.swords.magatsumi.tsubaRadius, GOLD_STOPS)}
			{metal(ids.bronze, art.swords.enten.tsubaRadius, BRONZE_STOPS)}
			{art.shards.map((shard, index) => (
				<clipPath key={shard.clip.slice(0, 24)} id={toShardId(ids, index)}>
					<path d={shard.clip} />
				</clipPath>
			))}
		</>
	);
}
