import { m } from "motion/react";
import { memo, type ReactNode } from "react";
import { toKoiTransform, toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import type { Blob } from "../art/blobs.ts";
import type { BristleStroke } from "../art/brush.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import { PALETTE } from "../art/palette.ts";
import { useVariant } from "./variant-context.ts";
import type { EntenIconValues } from "../enten-icon-values.ts";

/** Fins are translucent washes; rays and the pooled edge are darker ink on top. */
const FIN_STYLE = { washOpacity: 0.8, solidOpacity: 0.95, edgeWidth: 2.2, edgeOpacity: 0.7, rayOpacity: 0.55 } as const;

/** The wet edge along the S: a wide faint band and a narrow darker line, both on the red side. */
const SEAM_EDGE = [
	{ width: 9, opacity: 0.3 },
	{ width: 3.5, opacity: 0.45 },
] as const;

const GILL_OPACITY = { paper: 0.9, ink: 0.8 } as const;
const MOTTLE_OPACITY = { black: 0.55, redDark: 0.2, redLight: 0.3 } as const;
const GRAIN_OPACITY = { black: 0.22, red: 0.18 } as const;
const TEXTURE_OPACITY = { black: 0.6, red: 0.25 } as const;

type KoiArtProps = { ids: EntenIconIds; art: EntenArt };
type KoiBodyProps = KoiArtProps & { values: EntenIconValues };

/** Turn / scale about the disc centre (the origin of the koi's own frame). Only ever away from neutral during the scenic intro. */
const AT_DISC_CENTER = { transformBox: "view-box", originX: 0, originY: 0 } as const;

function Strokes({ strokes, color, opacity }: { strokes: ReadonlyArray<BristleStroke>; color: string; opacity: number }): ReactNode {
	return strokes.map((stroke) => <path key={stroke.d.slice(0, 24)} d={stroke.d} fill={color} fillOpacity={stroke.opacity * opacity} />);
}

/** Where the red koi's drawing is the black koi's, turned half a circle about the disc centre. */
const TURNED = "rotate(180)";

type DetailLook = {
	/** Fills of the patches and the pectoral fins, and the ink of the barbels. */
	white: string;
	vermilion: string;
	finBlack: string;
	finRed: string;
	finRayBlack: string;
	finRayRed: string;
	barbelBlack: string;
	barbelRed: string;
	outline?: string;
	outlineWidth?: number;
};

const PECTORAL_OPACITY = 0.5;
const PATCH_OPACITY = 0.94;

/** Scale hints, white patches and the pectoral fin of one koi (all in the koi's own frame; the caller clips them to its half). */
function KoiMarkings({ art, ids, side, look }: { art: EntenArt; ids: EntenIconIds; side: "black" | "red"; look: DetailLook }): ReactNode {
	const { detail } = art.koi;
	const edge = look.outline ? { stroke: look.outline, strokeWidth: look.outlineWidth, strokeLinejoin: "round" as const } : {};
	const isBlack = side === "black";
	const pectoral = (
		<g transform={isBlack ? undefined : TURNED}>
			<path d={detail.pectoral.outline} fill={isBlack ? look.finBlack : look.finRed} fillOpacity={PECTORAL_OPACITY} {...edge} />
			{detail.pectoral.rays && <path d={detail.pectoral.rays} fill={isBlack ? look.finRayBlack : look.finRayRed} fillOpacity={0.6} />}
		</g>
	);
	return (
		<>
			<rect
				x={-art.discRadius}
				y={-art.discRadius}
				width={2 * art.discRadius}
				height={2 * art.discRadius}
				fill={toUrl(isBlack ? ids.scaleBlack : ids.scaleRed)}
			/>
			{isBlack ? (
				<>
					<path d={detail.patches.blackWhite} fill={look.white} fillOpacity={PATCH_OPACITY} />
					<path d={detail.patches.blackRed} fill={look.vermilion} fillOpacity={PATCH_OPACITY} />
				</>
			) : (
				<path d={detail.patches.redWhite} fill={look.white} fillOpacity={PATCH_OPACITY} />
			)}
			{pectoral}
		</>
	);
}

function Barbels({ art, side, color, width }: { art: EntenArt; side: "black" | "red"; color: string; width?: number }): ReactNode {
	return (
		<path
			d={art.koi.detail.barbels}
			fill={color}
			transform={side === "red" ? TURNED : undefined}
			stroke={width ? color : undefined}
			strokeWidth={width}
			strokeLinejoin="round"
		/>
	);
}

/** Soft blotches (see `art/blobs.ts`): circles filled with a colour-to-clear radial gradient. */
export function SoftBlobs({ blobs, gradientId, opacity }: { blobs: ReadonlyArray<Blob>; gradientId: string; opacity: number }): ReactNode {
	return blobs.map((blob) => (
		<circle key={`${blob.cx},${blob.cy}`} cx={blob.cx} cy={blob.cy} r={blob.r} fill={toUrl(gradientId)} fillOpacity={blob.strength * opacity} />
	));
}

/** Keylines of the print look (`ukiyoe`): heavier in the glyph so they survive 16–64 px. */
const PRINT_KEYLINE = { fin: 3, finGlyph: 6, seam: 4.5, seamGlyph: 9, eye: 3, eyeGlyph: 6 } as const;
const PRINT_GRAIN_OPACITY = { red: 0.22, black: 0.35 } as const;

/** Both tail fins (they spin with a little extra sway, so they live in their own group). */
export const KoiFins = memo(function KoiFins({ art }: Pick<KoiArtProps, "art">): ReactNode {
	const { fins, gills, detail } = art.koi;
	const isSimple = gills.paper.length === 0;
	const isPrint = useVariant() === "ukiyoe";
	if (isPrint) {
		const width = isSimple ? PRINT_KEYLINE.finGlyph : PRINT_KEYLINE.fin;
		return (
			<g transform={toKoiTransform(art)} stroke={PALETTE.keyblock} strokeWidth={width} strokeLinejoin="round">
				<path d={fins.red.outline} fill={PALETTE.finRed} />
				<path d={fins.black.outline} fill={PALETTE.printFin} />
				<path d={detail.dorsal.outline} fill={PALETTE.finRed} transform={TURNED} />
				<path d={detail.dorsal.outline} fill={PALETTE.printFin} />
				{detail.dorsal.rays && <path d={detail.dorsal.rays} fill={PALETTE.keyblock} fillOpacity={0.6} stroke="none" transform={TURNED} />}
				{detail.dorsal.rays && <path d={detail.dorsal.rays} fill={PALETTE.keyblock} fillOpacity={0.6} stroke="none" />}
				{fins.red.rays && <path d={fins.red.rays} fill={PALETTE.keyblock} fillOpacity={0.6} stroke="none" />}
				{fins.black.rays && <path d={fins.black.rays} fill={PALETTE.keyblock} fillOpacity={0.6} stroke="none" />}
			</g>
		);
	}
	const opacity = isSimple ? FIN_STYLE.solidOpacity : FIN_STYLE.washOpacity;

	return (
		<g transform={toKoiTransform(art)}>
			{[
				{ fin: fins.red, color: PALETTE.finRed, edge: PALETTE.finRedEdge },
				{ fin: fins.black, color: isSimple ? PALETTE.finInkSolid : PALETTE.finInk, edge: PALETTE.finInkEdge },
			].map(({ fin, color, edge }) => (
				<g key={color}>
					<path
						d={fin.outline}
						fill={color}
						fillOpacity={opacity}
						stroke={edge}
						strokeWidth={FIN_STYLE.edgeWidth}
						strokeOpacity={FIN_STYLE.edgeOpacity}
						strokeLinejoin="round"
					/>
					{fin.rays && <path d={fin.rays} fill={edge} fillOpacity={FIN_STYLE.rayOpacity} />}
				</g>
			))}
			{[
				{ turned: true, color: PALETTE.finRed, edge: PALETTE.finRedEdge },
				{ turned: false, color: isSimple ? PALETTE.finInkSolid : PALETTE.finInk, edge: PALETTE.finInkEdge },
			].map(({ turned, color, edge }) => (
				<g key={color} transform={turned ? TURNED : undefined}>
					<path
						d={detail.dorsal.outline}
						fill={color}
						fillOpacity={opacity}
						stroke={edge}
						strokeWidth={FIN_STYLE.edgeWidth}
						strokeOpacity={FIN_STYLE.edgeOpacity}
						strokeLinejoin="round"
					/>
					{detail.dorsal.rays && <path d={detail.dorsal.rays} fill={edge} fillOpacity={FIN_STYLE.rayOpacity} />}
				</g>
			))}
		</g>
	);
});

/**
 * The yin-yang body in three groups, so the scenic intro can move the pieces apart: the red half (the disc that blooms),
 * the black half (swirls in, then is pushed across the cut), and the red koi's eye and gill on top. At rest the groups
 * have no transform and draw exactly like one picture.
 */
export const KoiBody = memo(function KoiBody({ ids, art, values }: KoiBodyProps): ReactNode {
	const isPrint = useVariant() === "ukiyoe";
	if (isPrint) return <PrintKoiBody ids={ids} art={art} values={values} />;
	return <InkKoiBody ids={ids} art={art} values={values} />;
});

/**
 * The same three groups as a woodblock print: flat vermilion and flat sumi blocks with a faint speckle where the baren
 * pressed the pigment unevenly, indigo keylines on the S and round the eyes. (The keyline round the disc is the sun
 * ring of the print layer, in front.)
 */
function PrintKoiBody({ ids, art, values }: KoiBodyProps): ReactNode {
	const { disc, blackHalf, seam, eyes, gills, grain } = art.koi;
	const isGlyph = art.isGlyph;
	const look: DetailLook = {
		white: PALETTE.koiWhite,
		vermilion: PALETTE.vermilion,
		finBlack: PALETTE.printFin,
		finRed: PALETTE.vermilionLight,
		finRayBlack: PALETTE.keyblock,
		finRayRed: PALETTE.keyblock,
		barbelBlack: PALETTE.keyblock,
		barbelRed: PALETTE.washi,
		outline: PALETTE.keyblock,
		outlineWidth: isGlyph ? 4 : 2,
	};
	const eyeLine = { fill: "none", stroke: PALETTE.keyblock, strokeWidth: isGlyph ? PRINT_KEYLINE.eyeGlyph : PRINT_KEYLINE.eye } as const;
	return (
		<g transform={toKoiTransform(art)}>
			<m.g style={{ ...AT_DISC_CENTER, x: values.redX, y: values.redY, scale: values.bloom, opacity: values.redOpacity }}>
				<path d={disc} fill={PALETTE.vermilion} />
				{grain && (
					<g clipPath={toUrl(ids.discClip)}>
						<path d={grain} fill={PALETTE.vermilionLight} fillOpacity={PRINT_GRAIN_OPACITY.red} />
					</g>
				)}
				<g clipPath={toUrl(ids.discClip)}>
					<KoiMarkings art={art} ids={ids} side="red" look={look} />
				</g>
			</m.g>
			<m.g style={{ ...AT_DISC_CENTER, x: values.blackX, y: values.blackY, rotate: values.blackAngle, scale: values.blackScale, opacity: values.blackOpacity }}>
				<path d={blackHalf} fill={PALETTE.printSumi} />
				{grain && (
					<g clipPath={toUrl(ids.blackClip)}>
						<path d={grain} fill={PALETTE.sumiStreak} fillOpacity={PRINT_GRAIN_OPACITY.black} />
					</g>
				)}
				<g clipPath={toUrl(ids.blackClip)}>
					<KoiMarkings art={art} ids={ids} side="black" look={look} />
				</g>
				<path d={seam} fill="none" stroke={PALETTE.keyblock} strokeWidth={isGlyph ? PRINT_KEYLINE.seamGlyph : PRINT_KEYLINE.seam} strokeLinecap="round" />
				<Strokes strokes={gills.paper} color={PALETTE.washi} opacity={1} />
				<path d={eyes.paper} {...eyeLine} />
				<path d={eyes.paper} fill={PALETTE.washi} />
				<Barbels art={art} side="black" color={look.barbelBlack} width={isGlyph ? 3 : 1} />
			</m.g>
			<m.g style={{ ...AT_DISC_CENTER, x: values.redX, y: values.redY, opacity: values.detailOpacity }}>
				<Strokes strokes={gills.ink} color={PALETTE.keyblock} opacity={1} />
				<path d={eyes.ink} {...eyeLine} />
				<path d={eyes.ink} fill={PALETTE.printSumi} />
				<Barbels art={art} side="red" color={look.barbelRed} width={isGlyph ? 3 : 1} />
			</m.g>
		</g>
	);
}

/** The painted (sumi-e) body. */
function InkKoiBody({ ids, art, values }: KoiBodyProps): ReactNode {
	const { disc, blackHalf, rim, rimWidth, seam, eyes, gills, mottles, grain, textured } = art.koi;
	const isGlyph = art.isGlyph;
	// A square over the disc: the area each texture filter fills (then clipped to its half).
	const R = art.discRadius;
	const textureArea = { x: -R, y: -R, width: 2 * R, height: 2 * R };
	const look: DetailLook = {
		white: PALETTE.koiWhite,
		vermilion: PALETTE.vermilion,
		finBlack: PALETTE.koiFinBlack,
		finRed: PALETTE.koiFinRed,
		finRayBlack: PALETTE.washi,
		finRayRed: PALETTE.vermilionEdge,
		barbelBlack: PALETTE.sumi,
		barbelRed: PALETTE.washi,
	};

	return (
		<g transform={toKoiTransform(art)}>
			<m.g style={{ ...AT_DISC_CENTER, x: values.redX, y: values.redY, scale: values.bloom, opacity: values.redOpacity }}>
				<path d={disc} fill={toUrl(ids.redWash)} />
				<g clipPath={toUrl(ids.discClip)}>
					<SoftBlobs blobs={mottles.redDark} gradientId={ids.redCloudDark} opacity={MOTTLE_OPACITY.redDark} />
					<SoftBlobs blobs={mottles.redLight} gradientId={ids.redCloudLight} opacity={MOTTLE_OPACITY.redLight} />
					{grain && <path d={grain} fill={PALETTE.vermilionStreak} fillOpacity={GRAIN_OPACITY.red} />}
					{textured && <rect {...textureArea} filter={toUrl(ids.redTexture)} opacity={TEXTURE_OPACITY.red} />}
					<KoiMarkings art={art} ids={ids} side="red" look={look} />
				</g>
			</m.g>
			<m.g style={{ ...AT_DISC_CENTER, x: values.blackX, y: values.blackY, rotate: values.blackAngle, scale: values.blackScale, opacity: values.blackOpacity }}>
				{SEAM_EDGE.map(({ width, opacity }) => (
					<path key={width} d={seam} fill="none" stroke={PALETTE.vermilionEdge} strokeWidth={width} strokeOpacity={opacity} strokeLinecap="round" />
				))}
				<path d={blackHalf} fill={PALETTE.sumi} />
				{/* Moonlit rim: fully transparent in light, a thin pale line in dark. */}
				<path d={rim} fill="none" stroke={PALETTE.inkRim} strokeWidth={rimWidth} strokeLinecap="round" style={{ strokeOpacity: PALETTE.inkRimOpacity }} />
				<g clipPath={toUrl(ids.blackClip)}>
					<SoftBlobs blobs={mottles.black} gradientId={ids.inkCloud} opacity={MOTTLE_OPACITY.black} />
					{grain && <path d={grain} fill={PALETTE.sumiStreak} fillOpacity={GRAIN_OPACITY.black} />}
					{textured && <rect {...textureArea} filter={toUrl(ids.inkTexture)} opacity={TEXTURE_OPACITY.black} />}
					<KoiMarkings art={art} ids={ids} side="black" look={look} />
				</g>
				<Strokes strokes={gills.paper} color={PALETTE.washi} opacity={GILL_OPACITY.paper} />
				<path d={eyes.paper} fill={PALETTE.washi} />
				<Barbels art={art} side="black" color={look.barbelBlack} width={isGlyph ? 3 : 1} />
			</m.g>
			<m.g style={{ ...AT_DISC_CENTER, x: values.redX, y: values.redY, opacity: values.detailOpacity }}>
				<Strokes strokes={gills.ink} color={PALETTE.oxblood} opacity={GILL_OPACITY.ink} />
				<path d={eyes.ink} fill={PALETTE.sumi} />
				<Barbels art={art} side="red" color={look.barbelRed} width={isGlyph ? 3 : 1} />
			</m.g>
		</g>
	);
}
