import { BADGE, BADGE_DOT, BADGE_INLINE, BADGE_WARN } from "../utils/chrome.ts";
import NavBadgeNumber from "./NavBadgeNumber.tsx";
import { m, useReducedMotion } from "motion/react";
import { useEntrance } from "../utils/entrance.ts";
import { EASE_OUT_STRONG } from "../utils/motion.ts";

import type { NavBadgeProps } from "../utils/sidebar-types.ts";
import type { ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

const POP = { type: "spring" as const, stiffness: 280, damping: 16, mass: 0.85 };
const ANCHOR = { x: "50%", y: "-50%" } as const;
const NO_ANCHOR = { x: 0, y: 0 } as const;

/**
 * Count / warning badge anchored to the icon box's top-right corner
 * (`x: 50%, y: -50%` composed with the pop scale so the anchor never shifts).
 * The same geometry is used in expanded and collapsed rails. `inline` drops the anchor for child rows.
 *
 * Trap: pass `enterIndex` from the parent row so the pop staggers with the entrance.
 *
 * @example
 * ```tsx
 * <NavBadge n={3} />
 * <NavBadge n={1} tone="warn" enterIndex={2} />
 * ```
 */
export default function NavBadge({ n, tone = "count", inline = false, enterIndex = 0 }: NavBadgeProps): ReactNode {
	// Hooks
	const reducePref = Boolean(useReducedMotion());
	const entrance = useEntrance();

	// Constants
	const reduce = reducePref || entrance.reduce;
	const delay = entrance.enabled && !entrance.done && entrance.inView && !reduce ? entrance.badgeDelay(enterIndex) : 0;
	const anchor = inline ? NO_ANCHOR : ANCHOR;
	const popTransition = reduce ? { duration: entrance.timing.reduceDuration, ease: EASE_OUT_STRONG, delay: 0 } : { ...POP, delay };

	return (
		<m.span
			transition={popTransition}
			data-crest-end={inline || undefined}
			className={cn(BADGE, inline && BADGE_INLINE, tone === "warn" && BADGE_WARN, tone === "dot" && BADGE_DOT)}
			exit={reduce ? { opacity: 0, ...anchor } : { opacity: 0, scale: 0.8, ...anchor }}
			animate={reduce ? { opacity: 1, ...anchor } : { opacity: 1, scale: 1, ...anchor }}
			initial={reduce ? { opacity: 0, ...anchor } : { opacity: 0, scale: 0.68, ...anchor }}
		>
			<NavBadgeNumber n={n} hidden={tone === "dot"} reduce={reduce} reduceDuration={entrance.timing.reduceDuration} />
		</m.span>
	);
}
