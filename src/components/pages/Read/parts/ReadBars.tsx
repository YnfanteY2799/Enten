import { m, useReducedMotion } from "motion/react";

import type { ReactNode } from "react";

/**
 * The layer that the bars and the tools of the reader lie in. It fades, and is `inert` while it is away.
 *
 * @example
 * ```tsx
 * <ReadBars shown={visible}><ReadTop … /></ReadBars>
 * ```
 */
export default function ReadBars({ shown, children }: { shown: boolean; children: ReactNode }): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	return (
		<m.div
			data-read-bars
			initial={false}
			inert={!shown}
			transition={{ duration: reduce ? 0 : 0.18 }}
			animate={shown ? { opacity: 1, visibility: "visible" } : { opacity: 0, transitionEnd: { visibility: "hidden" } }}
			className="pointer-events-none absolute inset-0 z-10"
		>
			{children}
		</m.div>
	);
}
