import useAutoHeight from "@/utils/hooks/useAutoHeight.ts";
import { useEffect, useRef, type ReactNode } from "react";
import { m, useReducedMotion } from "motion/react";

import type { Transition } from "motion/react";

/** Remeasure when the active step (or its body) changes. */
type SetupStepShellProps = { layoutKey: string | number; children: ReactNode };

/**
 * Card body height — critically damped, a touch heavy. Interruptible on locale
 * reflow so EN↔ES doesn’t thrash; step changes settle instead of snapping.
 */
const SETUP_HEIGHT_SPRING = {
	type: "spring",
	stiffness: 160,
	damping: 26,
	mass: 1.15,
	restDelta: 0.5,
	restSpeed: 10,
} as const satisfies Transition;

/**
 * Springs the step body height to the measured content.
 * Holds the last non-zero height across AnimatePresence `mode="wait"` so the card
 * does not collapse onto the action row between exit and enter.
 */
export default function SetupStepShell({ layoutKey, children }: SetupStepShellProps): ReactNode {
	// Refs
	const heldHeightRef = useRef<number>(0);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const { ref, height } = useAutoHeight<HTMLDivElement>([layoutKey], { includeParentBox: false, includeSelfBox: false });

	// Constants
	const target = height > 0 ? height : heldHeightRef.current;

	// Effects
	useEffect(() => {
		if (height > 0) heldHeightRef.current = height;
	}, [height]);

	return reduce ? (
		<div className="w-full">{children}</div>
	) : (
		<m.div
			initial={false}
			// One-shot measured accordion: real height (not layout/scale) so step copy does not squash.
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			animate={{ height: target > 0 ? target : "auto" }}
			transition={{ height: SETUP_HEIGHT_SPRING }}
			className="w-full overflow-hidden"
		>
			<div ref={ref} className="w-full">
				{children}
			</div>
		</m.div>
	);
}
