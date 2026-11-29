import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

/**
 * Three bouncing dots. Reduced motion is static dots.
 *
 * @example
 * ```tsx
 * <Dots size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Dots({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const dot = size * 0.24;
	return (
		<span className="flex items-center" style={{ gap: size * 0.14 }}>
			{[0, 1, 2].map((i) => (
				<m.span
					key={i}
					className="rounded-full bg-current"
					style={{ width: dot, height: dot }}
					animate={reduce ? undefined : { y: [0, -size * 0.3, 0], opacity: [0.5, 1, 0.5] }}
					transition={reduce ? undefined : { duration: speed, ease: EASE_IN_OUT, repeat: Infinity, delay: i * speed * 0.16 }}
				/>
			))}
		</span>
	);
}
