import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

/**
 * Equalizer bars. Reduced motion is static mid-height bars.
 *
 * @example
 * ```tsx
 * <Bars size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Bars({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const bar = Math.max(2, Math.round(size * 0.16));
	const minH = Math.max(bar, Math.round(size * 0.3));
	return (
		<span className="flex items-end" style={{ gap: Math.round(size * 0.1), height: size }}>
			{[0, 1, 2, 3].map((i) => (
				<m.span
					key={i}
					initial={false}
					// ponytail: scaleY + rounded-full slightly squashes caps at min scale; fine at loader size
					style={{ width: bar, height: reduce ? Math.round(size * 0.55) : size }}
					className="inline-block shrink-0 origin-bottom rounded-full bg-current"
					animate={reduce ? undefined : { scaleY: [minH / size, 1, minH / size] }}
					transition={reduce ? undefined : { duration: speed, ease: EASE_IN_OUT, repeat: Infinity, delay: i * speed * 0.12 }}
				/>
			))}
		</span>
	);
}
