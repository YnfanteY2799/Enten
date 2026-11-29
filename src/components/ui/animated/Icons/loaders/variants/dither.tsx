import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * Bayer-ordered dither cells. Reduced motion is a static grid.
 *
 * @example
 * ```tsx
 * <Dither size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Dither({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const n = 4;
	const gap = Math.max(1, size * 0.05);
	const cell = (size - gap * (n - 1)) / n;
	return (
		<span className="grid" style={{ gap, gridTemplateColumns: `repeat(${n}, ${cell}px)` }}>
			{BAYER_4.map((order) => (
				<m.span
					key={order}
					className="bg-current"
					style={{ width: cell, height: cell }}
					animate={reduce ? undefined : { opacity: [0.1, 1, 0.1] }}
					transition={reduce ? undefined : { duration: speed, ease: EASE_IN_OUT, repeat: Infinity, delay: (order / BAYER_4.length) * speed }}
				/>
			))}
		</span>
	);
}
