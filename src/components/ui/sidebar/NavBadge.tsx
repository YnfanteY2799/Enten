import { m, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils.ts";
import NavBadgeNumber from "./parts/NavBadgeNumber.tsx";
import { BADGE, BADGE_DOT, BADGE_WARN } from "./utils/chrome.ts";
import { EASE_OUT } from "./motion.ts";
import { useEntrance } from "./utils/entrance.ts";

import type { ReactNode } from "react";
import type { NavBadgeProps } from "./sidebar-types.ts";

const POP = {
	type: "spring" as const,
	stiffness: 280,
	damping: 16,
	mass: 0.85,
};

const ANCHOR = { x: "50%", y: "-50%" } as const;

/**
 * Count / warning badge anchored to the icon box's top-right corner
 * (`x: 50%, y: -50%` composed with the pop scale so the anchor never shifts).
 * The same geometry is used in expanded and collapsed rails.
 *
 * Trap: pass `enterIndex` from the parent row so the pop staggers with the entrance.
 *
 * @example
 * ```tsx
 * <NavBadge n={3} />
 * <NavBadge n={1} tone="warn" enterIndex={2} />
 * ```
 */
export default function NavBadge({ n, tone = "count", enterIndex = 0 }: NavBadgeProps): ReactNode {
	// Hooks
	const reducePref = Boolean(useReducedMotion());
	const entrance = useEntrance();

	// Constants
	const reduce = reducePref || entrance.reduce;
	const delay = entrance.enabled && !entrance.done && entrance.inView && !reduce ? entrance.badgeDelay(enterIndex) : 0;
	const popTransition = reduce ? { duration: entrance.timing.reduceDuration, ease: EASE_OUT, delay: 0 } : { ...POP, delay };

	return (
		<m.span
			className={cn(BADGE, tone === "warn" && BADGE_WARN, tone === "dot" && BADGE_DOT)}
			initial={reduce ? { opacity: 0, ...ANCHOR } : { opacity: 0, scale: 0.68, ...ANCHOR }}
			animate={reduce ? { opacity: 1, ...ANCHOR } : { opacity: 1, scale: 1, ...ANCHOR }}
			exit={reduce ? { opacity: 0, ...ANCHOR } : { opacity: 0, scale: 0.8, ...ANCHOR }}
			transition={popTransition}
		>
			<NavBadgeNumber n={n} hidden={tone === "dot"} reduce={reduce} reduceDuration={entrance.timing.reduceDuration} />
		</m.span>
	);
}
