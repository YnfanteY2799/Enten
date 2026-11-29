import type { ReactNode } from "react";

type Props = {
	id: string;
	/** Blur radius in px. Keep small — this filter is only applied to a tight blob layer. */
	blur?: number;
	/** Alpha gain in the color matrix (higher = tighter blobs). */
	contrast?: number;
	/** Alpha bias; with `contrast`, this forms the goo threshold. */
	threshold?: number;
	/** SVG filter region: x y width height. Defaults to a generous halo; flyouts should pass a tighter box. */
	region?: string;
};

/**
 * SVG goo / metaball filter for a small blob layer (mode toggle, nav wash).
 * Never apply this to text or icons — only to solid shapes in a clipped region.
 *
 * @example
 * ```tsx
 * <GooFilter id={filterId} blur={6} />
 * ```
 */
export default function GooFilter({ id, blur = 5, contrast = 18, threshold = 7, region = "-40% -40% 180% 180%" }: Props): ReactNode {
	const [x, y, width, height]: Array<string> = region.trim().split(/\s+/);
	return (
		<svg width="0" height="0" aria-hidden className="pointer-events-none absolute">
			<filter id={id} x={x} y={y} width={width} height={height} colorInterpolationFilters="sRGB">
				<feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="blur" />
				<feColorMatrix in="blur" mode="matrix" values={`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${-threshold}`} result="goo" />
			</filter>
		</svg>
	);
}
