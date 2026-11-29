import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { useId, type ReactNode } from "react";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";

/**
 * Two goo blobs that cross. Reduced motion parks them still.
 *
 * @example
 * ```tsx
 * <Metaballs size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Metaballs({ size, speed, reduce }: PartProps): ReactNode {
	// Hooks
	const id = useId().replace(/:/g, "");
	return (
		<svg width={size} height={size} viewBox="0 0 100 100" role="img">
			<title>Loading</title>
			<defs>
				<filter id={id}>
					<feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b" />
					<feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" />
				</filter>
			</defs>
			<g filter={`url(#${id})`} fill="currentColor">
				<m.circle
					r="15"
					cy="50"
					cx={reduce ? 40 : undefined}
					animate={reduce ? undefined : { cx: [30, 70, 30] }}
					transition={reduce ? undefined : { duration: speed * 1.6, ease: EASE_IN_OUT, repeat: Infinity }}
				/>
				<m.circle
					r="15"
					cy="50"
					cx={reduce ? 60 : undefined}
					animate={reduce ? undefined : { cx: [70, 30, 70] }}
					transition={reduce ? undefined : { duration: speed * 1.6, ease: EASE_IN_OUT, repeat: Infinity }}
				/>
			</g>
		</svg>
	);
}
