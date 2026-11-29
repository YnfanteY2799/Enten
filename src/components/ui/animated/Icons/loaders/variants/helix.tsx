import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

/**
 * Double-helix dots. Reduced motion is a static column.
 *
 * @example
 * ```tsx
 * <Helix size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Helix({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const rows = 7;
	const dot = size * 0.14;
	const amp = size * 0.32;
	return (
		<span className="relative" style={{ width: size, height: size }}>
			{Array.from({ length: rows }, (_, r) => {
				const top = (r / (rows - 1)) * (size - dot);
				const delay = (r / rows) * speed;
				return (
					<span key={top}>
						<m.span
							className="absolute rounded-full bg-current"
							style={{ width: dot, height: dot, left: size / 2 - dot / 2, top }}
							transition={reduce ? undefined : { duration: speed, ease: EASE_IN_OUT, repeat: Infinity, delay }}
							animate={reduce ? undefined : { x: [amp, -amp, amp], scale: [1, 0.5, 1], opacity: [1, 0.45, 1] }}
						/>
						<m.span
							className="absolute rounded-full bg-current"
							style={{ width: dot, height: dot, left: size / 2 - dot / 2, top }}
							transition={reduce ? undefined : { duration: speed, ease: EASE_IN_OUT, repeat: Infinity, delay }}
							animate={reduce ? undefined : { x: [-amp, amp, -amp], scale: [0.5, 1, 0.5], opacity: [0.45, 1, 0.45] }}
						/>
					</span>
				);
			})}
		</span>
	);
}
