import { m, type MotionStyle } from "motion/react";
import type { ReactNode } from "react";
import { VIEW_SIZE } from "../enten-icon-motion.ts";

type LayerSvgProps = {
	children: ReactNode;
	/** Motion style for the whole layer (e.g. the koi spin). Animated layers are promoted with `will-change`. */
	style?: MotionStyle;
};

/**
 * One full-size, stacked SVG layer of the icon, all sharing the 1024 canvas.
 *
 * The icon is split into several of these instead of one SVG because a browser repaints a whole SVG when anything
 * inside it moves. With the spin applied to a layer's own `<svg>` element, the rotation is a compositor transform:
 * the drawn koi is rasterised once and only turned each frame, and the static paper and katana never repaint.
 */
export default function LayerSvg({ children, style }: LayerSvgProps): ReactNode {
	return (
		<m.svg
			aria-hidden
			viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
			className="pointer-events-none absolute inset-0 size-full overflow-visible"
			style={style ? { willChange: "transform", ...style } : undefined}
		>
			{children}
		</m.svg>
	);
}
