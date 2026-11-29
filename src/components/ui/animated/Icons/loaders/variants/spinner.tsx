import { m } from "motion/react";

import type { PartProps } from "../shared.ts";

import type { ReactNode } from "react";

/**
 * Arc spinner. Reduced motion is a static arc.
 *
 * @example
 * ```tsx
 * <Spinner size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Spinner({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const stroke = Math.max(2, size * 0.09);
	const r = (size - stroke) / 2;
	return (
		<m.svg
			width={size}
			height={size}
			viewBox={`0 0 ${size} ${size}`}
			animate={reduce ? undefined : { rotate: 360 }}
			transition={reduce ? undefined : { duration: speed, ease: "linear", repeat: Infinity }}
		>
			<circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={stroke} />
			<path
				fill="none"
				strokeWidth={stroke}
				stroke="currentColor"
				strokeLinecap="round"
				d={`M ${size / 2} ${size / 2 - r} A ${r} ${r} 0 0 1 ${size / 2 + r} ${size / 2}`}
			/>
		</m.svg>
	);
}
