import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

const NEWTON_BALLS = [0, 1, 2, 3, 4];

/**
 * Newton cradle — only the outer balls move. Reduced motion is static.
 *
 * @example
 * ```tsx
 * <Newton size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Newton({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const d = size * 0.2;
	const out = d * 1.1;
	const moves: Record<number, { x: Array<number>; times: Array<number> }> = {
		0: { x: [0, -out, 0, 0], times: [0, 0.28, 0.5, 1] },
		4: { x: [0, 0, out, 0], times: [0, 0.5, 0.78, 1] },
	};

	return (
		<span className="flex items-center justify-center" style={{ height: d }}>
			{NEWTON_BALLS.map((i) => {
				const move = moves[i];
				return (
					<m.span
						key={i}
						style={{ width: d, height: d }}
						className="rounded-full bg-current"
						animate={reduce || !move ? undefined : { x: move.x }}
						transition={reduce || !move ? undefined : { duration: speed * 1.5, ease: EASE_IN_OUT, repeat: Infinity, times: move.times }}
					/>
				);
			})}
		</span>
	);
}
