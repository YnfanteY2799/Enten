import { m, type MotionValue } from "motion/react";
import { useMotionState } from "./use-motion-state.ts";
import { memo, type ReactNode } from "react";
import { toOrigin, toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import LayerSvg from "./LayerSvg.tsx";
import TileClip from "./TileClip.tsx";
import { getUkiyoeArt, type UkiyoeArt } from "../art/ukiyoe.ts";
import { circlePath, joinPaths, type Point } from "../art/geometry.ts";
import { PALETTE } from "../art/palette.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import { VIEW_SIZE } from "../enten-icon-motion.ts";
import { getAlongBlade, getCutAxis, PRINT_WIPE_FEATHER, type EntenIconValues, type PrintValues } from "../enten-icon-values.ts";

/**
 * The woodblock-print layers of the `scenicUkiyoE` entrance: the back one (sky, mist, registration marks) sits between
 * the paper and the koi, the front one (the great wave, its spray, the sun's keyline ring, the seal) between the koi and
 * the katana. Both are mounted only while that intro runs (`values.print.isActive` flips twice per intro), so the
 * steady state renders exactly the same elements as the other entrances.
 */

type LayerProps = { ids: EntenIconIds; art: EntenArt; values: EntenIconValues };

const SKY_STOPS = [
	{ offset: 0, opacity: 1 },
	{ offset: 0.4, opacity: 0.6 },
	{ offset: 1, opacity: 0 },
] as const;
/** Mist bands are flat colour with a bokashi along the top edge (darker pink fading down into the band). */
const MIST_STOPS = [
	{ offset: 0, color: PALETTE.cloudShade },
	{ offset: 0.55, color: PALETTE.cloud },
] as const;
const SPRAY_OUTLINE = 2.5;
/** The wave rocks about its base, low on the left (% of the layer), where it rises out of the water. */
const WAVE_PIVOT = "25% 95%";
const HALF_PLANE_REACH = 2400;
/** The halves overlap this far across the blade line, so no anti-aliased seam shows before the cut opens them. */
const HALF_PLANE_OVERLAP = 2;

function usePrintActive(values: PrintValues): boolean {
	return useMotionState(values.isActive);
}

/**
 * A soft-edged wipe: a band of white (with a feathered right edge) slid left → right by `offset`. At 0 it covers
 * nothing; at `VIEW_SIZE + feather` it covers the whole tile.
 */
function WipeMask({ id, featherId, offset }: { id: string; featherId: string; offset: MotionValue<number> }): ReactNode {
	const width = VIEW_SIZE + PRINT_WIPE_FEATHER;
	return (
		<>
			<linearGradient id={featherId} x1="0" y1="0" x2="1" y2="0">
				<stop offset={0} stopColor="#fff" />
				<stop offset={VIEW_SIZE / width} stopColor="#fff" />
				<stop offset={1} stopColor="#fff" stopOpacity={0} />
			</linearGradient>
			<mask id={id} maskUnits="userSpaceOnUse" x={-VIEW_SIZE} y={-VIEW_SIZE} width={3 * VIEW_SIZE} height={3 * VIEW_SIZE}>
				<m.rect x={-width} y={-VIEW_SIZE} width={width} height={3 * VIEW_SIZE} fill={toUrl(featherId)} style={{ x: offset }} />
			</mask>
		</>
	);
}

/** Sky, mist and kentō: behind the koi. */
export function PrintBackLayer({ ids, art, values }: LayerProps): ReactNode {
	const isActive = usePrintActive(values.print);
	if (!isActive) return null;
	return <PrintBack ids={ids} ukiyoe={getUkiyoeArt(art.isGlyph)} values={values.print} />;
}

const PrintBack = memo(function PrintBack({ ids, ukiyoe, values }: { ids: EntenIconIds; ukiyoe: UkiyoeArt; values: PrintValues }): ReactNode {
	const { print } = ukiyoe;
	const [left, right] = print.mist;
	return (
		<TileClip>
			<LayerSvg style={{ opacity: values.skyOpacity }}>
				<defs>
					<linearGradient id={ids.printSky} x1="0" y1="0" x2="0" y2={print.skyDepth} gradientUnits="userSpaceOnUse">
						{SKY_STOPS.map(({ offset, opacity }) => (
							<stop key={offset} offset={offset} style={{ stopColor: PALETTE.sky, stopOpacity: opacity }} />
						))}
					</linearGradient>
					<WipeMask id={ids.printSkyWipe} featherId={ids.printFeatherBack} offset={values.skyWipe} />
				</defs>
				<rect width={VIEW_SIZE} height={print.skyDepth} fill={toUrl(ids.printSky)} mask={toUrl(ids.printSkyWipe)} />
			</LayerSvg>
			{[
				{ band: left, x: values.mistLeftX, gradient: ids.printMist },
				{ band: right, x: values.mistRightX, gradient: ids.printMistRight },
			].map(({ band, x, gradient }) => (
				<LayerSvg key={gradient} style={{ x, opacity: values.mistOpacity }}>
					<linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
						{MIST_STOPS.map(({ offset, color }) => (
							<stop key={offset} offset={offset} style={{ stopColor: color }} />
						))}
					</linearGradient>
					<path d={band.d} fill={toUrl(gradient)} />
				</LayerSvg>
			))}
			{print.kento && (
				<LayerSvg style={{ opacity: values.kento }}>
					<path d={print.kento} fill="none" stroke={PALETTE.keyblock} strokeWidth={print.kentoWidth} strokeLinecap="square" />
				</LayerSvg>
			)}
		</TileClip>
	);
});

/** Wave, spray, the sun's keyline and the seal: in front of the koi, behind the katana. */
export function PrintFrontLayer({ ids, art, values }: LayerProps): ReactNode {
	const isActive = usePrintActive(values.print);
	if (!isActive) return null;
	return <PrintFront ids={ids} art={art} ukiyoe={getUkiyoeArt(art.isGlyph)} values={values.print} />;
}

/** Two half-planes either side of the blade line (through the disc centre): the two halves of the cut wave. */
function getHalfPlanes(art: EntenArt): [string, string] {
	const [cx, cy] = art.center;
	const [ax, ay] = getAlongBlade(art.katanaRotation);
	const [nx, ny] = getCutAxis(art.katanaRotation);
	const L = HALF_PLANE_REACH;
	const half = (sign: number): string => {
		const [ox, oy] = [-sign * nx * HALF_PLANE_OVERLAP, -sign * ny * HALF_PLANE_OVERLAP];
		const points: Array<Point> = [
			[cx - ax * L + ox, cy - ay * L + oy],
			[cx + ax * L + ox, cy + ay * L + oy],
			[cx + ax * L + sign * nx * L, cy + ay * L + sign * ny * L],
			[cx - ax * L + sign * nx * L, cy - ay * L + sign * ny * L],
		];
		return `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z`;
	};
	return [half(1), half(-1)];
}

type FrontProps = { ids: EntenIconIds; art: EntenArt; ukiyoe: UkiyoeArt; values: PrintValues };

type WaveCut = { maskId: string; d: string };

/**
 * The wave in its own layer: colour blocks (sliding into register) and the keyblock (wiped on). Whole until the cut;
 * after it, each half is one of these with `cut` set.
 */
function WaveLayer({
	ukiyoe,
	values,
	ids,
	cut,
	x,
	y,
}: Pick<FrontProps, "ukiyoe" | "values"> & { ids: WaveIds; cut?: WaveCut; x: MotionValue<string>; y: MotionValue<string> }): ReactNode {
	const { wave } = ukiyoe;
	return (
		<LayerSvg style={{ x, y, rotate: values.waveRotate, transformOrigin: WAVE_PIVOT, opacity: values.waveFade }}>
			<defs>
				{cut && (
					// A mask, not a clipPath: a clip is applied to each shape on its own, so the blue under the foam would bleed
					// through the anti-aliased cut edge as a hairline; a mask cuts the composited half as one picture.
					<mask id={cut.maskId} maskUnits="userSpaceOnUse" x={-VIEW_SIZE} y={-VIEW_SIZE} width={3 * VIEW_SIZE} height={3 * VIEW_SIZE}>
						<path d={cut.d} fill="#fff" />
					</mask>
				)}
				<clipPath id={ids.body}>
					<path d={wave.body} />
				</clipPath>
				<WipeMask id={ids.keyline} featherId={ids.feather} offset={values.keylineWipe} />
			</defs>
			<g mask={cut ? toUrl(cut.maskId) : undefined}>
				<m.g style={{ x: values.waveShiftX, y: values.waveShiftY, opacity: values.waveOpacity }}>
					<path d={wave.body} fill={PALETTE.prussian} />
					<path d={wave.stripes} fill="none" stroke={PALETTE.prussianLight} strokeWidth={wave.stripeWidth} strokeLinecap="round" clipPath={toUrl(ids.body)} />
					<path d={wave.hollow} fill={PALETTE.prussianDeep} />
					<path d={wave.foam} fill={PALETTE.foam} />
				</m.g>
				<path d={wave.keyline} fill="none" stroke={PALETTE.keyblock} strokeWidth={wave.keylineWidth} strokeLinejoin="round" mask={toUrl(ids.keyline)} />
			</g>
		</LayerSvg>
	);
}

type WaveIds = { body: string; keyline: string; feather: string };

const PrintFront = memo(function PrintFront({ ids, art, ukiyoe, values }: FrontProps): ReactNode {
	const { wave, print } = ukiyoe;
	const [halfA, halfB] = getHalfPlanes(art);
	const spray = joinPaths(wave.spray.map(({ x, y, r }) => circlePath(x, y, r)));
	const sealCenter: Point = [print.seal.x + print.seal.width / 2, print.seal.y + print.seal.height / 2];
	const isCut = useMotionState(values.isWaveCut);
	const idsA: WaveIds = { body: ids.printWaveBodyA, keyline: ids.printKeylineA, feather: ids.printFeatherA };
	const halves = [
		{ x: values.waveAX, y: values.waveAY, cut: { maskId: ids.printHalfA, d: halfA }, ids: idsA },
		{
			x: values.waveBX,
			y: values.waveBY,
			cut: { maskId: ids.printHalfB, d: halfB },
			ids: { body: ids.printWaveBodyB, keyline: ids.printKeylineB, feather: ids.printFeatherB },
		},
	];

	return (
		<TileClip>
			<LayerSvg style={{ opacity: values.sunRing }}>
				<defs>
					<WipeMask id={ids.printKeyline} featherId={ids.printFeatherFront} offset={values.keylineWipe} />
				</defs>
				<circle
					cx={art.center[0]}
					cy={art.center[1]}
					r={art.discRadius + print.sunRing.width / 2}
					fill="none"
					stroke={PALETTE.keyblock}
					strokeWidth={print.sunRing.width}
					mask={toUrl(ids.printKeyline)}
				/>
			</LayerSvg>
			{isCut ? (
				halves.map((half) => <WaveLayer key={half.cut.maskId} ukiyoe={ukiyoe} values={values} {...half} />)
			) : (
				<WaveLayer ukiyoe={ukiyoe} values={values} ids={idsA} x={values.waveAX} y={values.waveAY} />
			)}
			{spray && (
				<LayerSvg style={{ x: values.sprayX, y: values.sprayY, scale: values.sprayScale, opacity: values.sprayOpacity, transformOrigin: toOrigin(wave.crest) }}>
					<path d={spray} fill={PALETTE.foam} stroke={PALETTE.keyblock} strokeWidth={SPRAY_OUTLINE} />
				</LayerSvg>
			)}
			<LayerSvg style={{ scale: values.sealScale, opacity: values.sealOpacity, transformOrigin: toOrigin(sealCenter) }}>
				<path d={print.seal.outline} fill={PALETTE.seal} />
				<path d={print.seal.glyphs} fill="none" stroke={PALETTE.sealInk} strokeWidth={print.seal.strokeWidth} strokeLinecap="square" />
			</LayerSvg>
		</TileClip>
	);
});
