import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

/**
 * 3×3 pulse matrix. Delay is keyed by x+y so the wave reads as a diagonal. Reduced motion is a static grid.
 *
 * @example
 * ```tsx
 * <DotMatrix size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function DotMatrix({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const n = 3;
	const gap = size * 0.14;
	const dot = (size - gap * (n - 1)) / n;
	const cells = Array.from({ length: n * n }, (_, idx) => idx);
	return (
		<span className="grid" style={{ gap, gridTemplateColumns: `repeat(${n}, ${dot}px)` }}>
			{cells.map((idx) => {
				const x = idx % n;
				const y = Math.floor(idx / n);
				const delay = ((x + y) / (2 * (n - 1))) * speed;
				return (
					<m.span
						key={idx}
						className="rounded-full bg-current"
						style={{ width: dot, height: dot }}
						animate={reduce ? undefined : { opacity: [0.2, 1, 0.2], scale: [0.7, 1, 0.7] }}
						transition={reduce ? undefined : { duration: speed, ease: EASE_IN_OUT, repeat: Infinity, delay }}
					/>
				);
			})}
		</span>
	);
}
