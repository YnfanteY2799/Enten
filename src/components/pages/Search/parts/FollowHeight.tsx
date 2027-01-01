import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { m, useReducedMotion, type Transition } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

type FollowHeightProps = {
	id?: string;
	/** Opens from nothing when it mounts (a row's details). Off for a block that is already there and only grows (Fresh's list). */
	appear?: boolean;
	className?: string;
	/** Another curve than the quick one of a row, for something that moves half the page. */
	transition?: Transition;
	children: ReactNode;
};

const FOLLOW: Transition = { duration: 0.32, ease: MOTION_EASE_SMOOTH };

/**
 * A block that follows its content's height on one curve: a row's details as the file list replaces the placeholder lines, Fresh's
 * card as it opens to all its rows. Inside `AnimatePresence` it also closes to nothing.
 *
 * Why it measures instead of animating to `auto`: `auto` is read once, when the animation starts; content that grows later jumped.
 *
 * @example
 * ```tsx
 * <AnimatePresence>{open && <FollowHeight key="details" id={id}><Details /></FollowHeight>}</AnimatePresence>
 * ```
 */
export default function FollowHeight({ id, appear = true, className, transition = FOLLOW, children }: FollowHeightProps): ReactNode {
	// Refs
	const innerRef = useRef<HTMLDivElement>(null);

	// State
	const [height, setHeight] = useState<number | "auto">("auto");

	// Hooks
	const reduced = Boolean(useReducedMotion());

	// Effects
	useEffect(() => {
		const inner = innerRef.current;
		if (!inner) return;
		const observer = new ResizeObserver(([entry]) => setHeight(entry?.borderBoxSize[0]?.blockSize ?? inner.offsetHeight));
		observer.observe(inner);
		return (): void => observer.disconnect();
	}, []);

	return (
		<m.div
			id={id}
			// The height is meant, as in `FoldBox`: a scale would squash what is inside.
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			animate={{ height, opacity: 1 }}
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			exit={{ height: 0, opacity: 0 }}
			className={cn("overflow-clip", className)}
			initial={appear ? { height: 0, opacity: 0 } : false}
			transition={reduced ? { duration: 0 } : transition}
		>
			<div ref={innerRef}>{children}</div>
		</m.div>
	);
}
