import { STATE_VARIANTS } from "../utils/motion.ts";
import { m, useReducedMotion } from "motion/react";
import PresenceShield from "./PresenceShield.tsx";

import type { ReactNode } from "react";

/**
 * One of the two states of Search, or what belongs to one. It steps out before the other comes in, so give it a key and an `AnimatePresence`.
 *
 * Shielded: something mounting in the leaving state (Fresh answering mid-switch) must not hold the next one back.
 *
 * @example
 * ```tsx
 * <AnimatePresence mode="wait" initial={false}>
 *   <StateSwap key={searching ? "results" : "open"}>{…}</StateSwap>
 * </AnimatePresence>
 * ```
 */
export default function StateSwap({ className, children }: { className?: string; children: ReactNode }): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	return (
		<m.div variants={STATE_VARIANTS} initial={reduced ? false : "hidden"} animate="shown" exit={reduced ? undefined : "gone"} className={className}>
			<PresenceShield>{children}</PresenceShield>
		</m.div>
	);
}
