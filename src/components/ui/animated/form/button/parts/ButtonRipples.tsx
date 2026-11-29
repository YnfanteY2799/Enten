import { EASE_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";

/** Press-origin ink blob (local coords + diameter that covers corners). */
export type Ripple = { id: number; x: number; y: number; size: number };

export function ButtonRipples({ ripples, onComplete }: { ripples: Array<Ripple>; onComplete: (id: number) => void }): ReactNode {
	return (
		<span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
			{ripples.map(({ id, size, y, x }) => (
				<m.span
					key={id}
					aria-hidden
					className="absolute rounded-full"
					initial={{ scale: 0.2, opacity: 0 }}
					onAnimationComplete={() => onComplete(id)}
					animate={{ scale: 1, opacity: [0, 0.28, 0] }}
					transition={{ scale: { duration: 0.48, ease: EASE_OUT }, opacity: { duration: 0.48, times: [0, 0.22, 1], ease: EASE_OUT } }}
					style={{
						top: y,
						left: x,
						width: size,
						height: size,
						marginTop: -size / 2,
						marginLeft: -size / 2,
						background: "radial-gradient(circle at center, currentColor 0%, transparent 68%)",
					}}
				/>
			))}
		</span>
	);
}
