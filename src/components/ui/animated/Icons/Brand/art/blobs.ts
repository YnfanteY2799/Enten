/**
 * Soft blotches: paper pulp and pigment pooling. Each is drawn as a circle filled with a radial fade (colour → clear),
 * so the art only stores where they are, how big and how strong.
 *
 * Gradients are fine here because the layers that hold them are rasterised once and then only moved by the
 * compositor (see `parts/LayerSvg.tsx`); they are not repainted every frame.
 */

/** One blotch: centre, radius and strength (0–1, multiplied into the layer opacity). */
export type Blob = { cx: number; cy: number; r: number; strength: number };

export type BlobSpec = {
	count: number;
	minRadius: number;
	radiusSpread: number;
	minStrength: number;
	strengthSpread: number;
};

/** `count` blobs at positions from `place`, with random radius and strength from the spec ranges. */
export function scatterBlobs(random: () => number, spec: BlobSpec, place: () => [number, number]): Array<Blob> {
	return Array.from({ length: spec.count }, () => {
		const [cx, cy] = place();
		return { cx, cy, r: spec.minRadius + random() * spec.radiusSpread, strength: spec.minStrength + random() * spec.strengthSpread };
	});
}
