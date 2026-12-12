import type { Point } from "./art/geometry.ts";
import type { EntenArt } from "./enten-icon-art.ts";
import { VIEW_SIZE } from "./enten-icon-motion.ts";

/** Element ids are unique per icon instance, so several icons on one page never share masks or gradients. */
const ID_NAMES = [
	"tile",
	"brush",
	"wipe",
	"draw",
	"blade",
	"glint",
	"flash",
	"redWash",
	"steel",
	"entenSteel",
	"gold",
	"bronze",
	"silver",
	"shard",
	"cloudLight",
	"cloudDark",
	"inkCloud",
	"bleedInk",
	"bleedIndigo",
	"redCloudDark",
	"redCloudLight",
	"blackClip",
	"discClip",
	"scaleBlack",
	"scaleRed",
	"inkTexture",
	"redTexture",
	"paperTexture",
	"printSky",
	"printSkyWipe",
	"printMist",
	"printFeatherBack",
	"printFeatherFront",
	"printMistRight",
	"printKeyline",
	"printKeylineA",
	"printKeylineB",
	"printFeatherA",
	"printFeatherB",
	"printHalfA",
	"printHalfB",
	"printWaveBodyA",
	"printWaveBodyB",
] as const;

export type EntenIconIds = Record<(typeof ID_NAMES)[number], string>;

export function createEntenIconIds(uid: string): EntenIconIds {
	const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, "");
	return Object.fromEntries(ID_NAMES.map((name) => [name, `enten-${name}-${safeUid}`])) as EntenIconIds;
}

export function toUrl(id: string): string {
	return `url(#${id})`;
}

/** Places the sword's local drawing (tsuba at the origin, tip along +x) on the canvas. */
export function toKatanaTransform(art: EntenArt): string {
	return `translate(${art.katanaOrigin[0]} ${art.katanaOrigin[1]}) rotate(${art.katanaRotation})`;
}

/** Places the koi drawing (disc centre at the origin) on the canvas at its rest rotation. */
export function toKoiTransform(art: EntenArt): string {
	return `translate(${art.center[0]} ${art.center[1]}) rotate(${art.koiRotation})`;
}

export function toShardId(ids: EntenIconIds, index: number): string {
	return `${ids.shard}-${index}`;
}

/** A canvas point as a CSS `transform-origin` on a full-size layer. */
export function toOrigin([x, y]: Point): string {
	return `${(x / VIEW_SIZE) * 100}% ${(y / VIEW_SIZE) * 100}%`;
}
