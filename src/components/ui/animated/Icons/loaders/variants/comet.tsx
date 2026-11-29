import type { PartProps } from "../shared.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";

const COMET_TRAIL = [0, 1, 2, 3, 4, 5];

/**
 * Orbiting comet trail. Reduced motion is a static trail.
 *
 * @example
 * ```tsx
 * <Comet size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Comet({ size, speed, reduce }: PartProps): ReactNode {
	// Constants
	const head = size * 0.2;
	const r = size / 2 - head / 2;
	return (
		<span className="relative" style={{ width: size, height: size }}>
			<m.span
				className="absolute inset-0"
				animate={reduce ? undefined : { rotate: 360 }}
				transition={reduce ? undefined : { duration: speed, ease: "linear", repeat: Infinity }}
			>
				{COMET_TRAIL.map((i) => {
					const scale = 1 - i * 0.13;
					const sz = head * scale;
					return (
						<span
							key={i}
							className="absolute top-1/2 left-1/2 rounded-full bg-current"
							style={{
								width: sz,
								height: sz,
								marginTop: -sz / 2,
								marginLeft: -sz / 2,
								opacity: 1 - i * 0.16,
								transform: `rotate(${-i * 15}deg) translateY(${-r}px)`,
							}}
						/>
					);
				})}
			</m.span>
		</span>
	);
}
