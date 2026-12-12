import { createEntenBladeArt, type EntenBladeArt } from "./art/enten-blade.ts";
import { createMagatsumiArt, type MagatsumiArt } from "./art/magatsumi.ts";
import { createBladeShape, type SwordSpec } from "./art/blade-shape.ts";
import { createKoiArt, type KoiArt, type KoiSpec } from "./art/koi.ts";
import { createShards, type ShardArt } from "./art/sword-shards.ts";
import { createPaperArt } from "./art/paper.ts";

import type { Point } from "./art/geometry.ts";

/**
 * The two drawings of the icon, generated from code at module load (no image files). All coordinates are on the
 * 1024×1024 canvas. The full drawing is for large sizes; the glyph (thicker blade, solid fins, bigger eyes, less
 * detail) stays legible at 16–64 px.
 */

export type EntenArt = {
	/** The small-size drawing (the scenic intro simplifies itself for it). */
	isGlyph: boolean;
	koi: KoiArt;
	/** The two swords, drawn on the same silhouette in the same slot: Magatsumi (the default) and Enten (`breakLoop`). */
	swords: { magatsumi: MagatsumiArt; enten: EntenBladeArt };
	/** The shared blade silhouette (sword frame): the glint clip. */
	blade: string;
	/** Half-width of the blade at the tsuba, for the sheen gradients. */
	bladeHalfWidth: number;
	/** How a sword snaps when the other one strikes it (`breakLoop`): its pieces, and where the strike lands (canvas). */
	shards: Array<ShardArt>;
	impact: Point;
	/** Centre of the yin-yang disc (the rotation pivot). */
	center: Point;
	/** Rest rotation of the koi (degrees): black head top-left, red head bottom-right. */
	koiRotation: number;
	/** Radius that covers the koi including the fins: the size of the paint-on wipe. */
	halfSize: number;
	/** Radius of the yin-yang disc: droplets fly out from its edge. */
	discRadius: number;
	/** Where the sword's local frame sits: the tsuba centre, and the direction toward the tip. */
	katanaOrigin: Point;
	katanaRotation: number;
	/** Katana ends, used for the draw-on mask, flash and glint path. */
	pommel: Point;
	tip: Point;
	/** Width of the slash flash line. */
	flashWidth: number;
};

type ArtSpec = {
	center: Point;
	koi: KoiSpec;
	katana: SwordSpec;
	/** Where the sword snaps (local x along the blade, increasing), and where the other blade strikes it. */
	cuts: ReadonlyArray<number>;
	impactAt: number;
	halfSize: number;
	/** Distance from the disc centre back to the tsuba, along the blade. */
	tsubaOffset: number;
	flashWidth: number;
};

/** The sword runs from top-right (handle) to bottom-left (tip): 135° from +x. */
const KATANA_ROTATION = 135;
const KOI_ROTATION = -45;
/** Space past the handle end (v6.7's pommel ring): the draw mask, flash and glint still run from here. */
const POMMEL_REACH = 60;

function createArt(spec: ArtSpec): EntenArt {
	const { center, koi, katana, cuts, impactAt, halfSize, tsubaOffset, flashWidth } = spec;
	const shape = createBladeShape(katana);
	const rad = (KATANA_ROTATION * Math.PI) / 180;
	const along: Point = [Math.cos(rad), Math.sin(rad)];
	const at = (distance: number): Point => [center[0] + along[0] * distance, center[1] + along[1] * distance];

	return {
		center,
		halfSize,
		flashWidth,
		blade: shape.blade,
		isGlyph: koi.simple,
		koi: createKoiArt(koi),
		discRadius: koi.radius,
		koiRotation: KOI_ROTATION,
		katanaOrigin: at(-tsubaOffset),
		katanaRotation: KATANA_ROTATION,
		impact: at(-tsubaOffset + impactAt),
		bladeHalfWidth: shape.bladeHalfWidth,
		shards: createShards(katana, cuts, shape.tipX),
		pommel: at(-tsubaOffset - katana.hilt - POMMEL_REACH),
		tip: at(-tsubaOffset + katana.length + katana.width * 0.55),
		swords: { magatsumi: createMagatsumiArt(katana), enten: createEntenBladeArt(katana) },
	};
}

/** Detailed drawing for large sizes. */
export const FULL_ART: EntenArt = createArt({
	center: [500, 524],
	koi: { radius: 330, finHeight: 0.3, finSpan: 62, simple: false, seed: 600 },
	katana: { length: 762.2, width: 38, hilt: 200, sori: 26, simple: false, seed: 300 },
	cuts: [300, 455, 600],
	impactAt: 380,
	halfSize: 430,
	tsubaOffset: 335,
	flashWidth: 34,
});

/** Optical-size drawing for small sizes. */
export const GLYPH_ART: EntenArt = createArt({
	center: [506, 520],
	koi: { radius: 352, finHeight: 0.22, finSpan: 50, simple: true, seed: 700 },
	katana: { length: 806.6, width: 56, hilt: 178, sori: 30, simple: true, seed: 400 },
	cuts: [380],
	impactAt: 380,
	halfSize: 440,
	tsubaOffset: 352,
	flashWidth: 54,
});

/** Washi tile, shared by both drawings. */
export const PAPER_ART = createPaperArt(21);

/** Rendered sizes below this (px) use the glyph drawing when `optical="auto"`. */
export const GLYPH_BELOW_PX = 72;
