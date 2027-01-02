import { m, useReducedMotion, type Transition } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { GLIDE, setGliding } from "../utils/motion.ts";

type FollowHeightProps = {
	id?: string;
	className?: string;
	/** Another curve than the quick one of a row, for something that moves half the page. */
	transition?: Transition;
	children: ReactNode;
};

/**
 * A block that opens from nothing and follows its content's height on one curve: a row's details as the file list replaces the
 * placeholder lines. Inside `AnimatePresence` it also closes to nothing. For a block that is always there, `GlideHeight`.
 *
 * Why it measures instead of animating to `auto`: `auto` is read once, when the animation starts; content that grows later jumped.
 *
 * @example
 * ```tsx
 * <AnimatePresence>{open && <FollowHeight key="details" id={id}><Details /></FollowHeight>}</AnimatePresence>
 * ```
 */
export default function FollowHeight({ id, className, transition = GLIDE, children }: FollowHeightProps): ReactNode {
	// Refs
	const boxRef = useRef<HTMLDivElement>(null);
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
			ref={boxRef}
			onAnimationStart={(): void => setGliding(boxRef.current, true)}
			onAnimationComplete={(): void => setGliding(boxRef.current, false)}
			// The height is meant, as in `FoldBox`: a scale would squash what is inside.
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			animate={{ height, opacity: 1 }}
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			exit={{ height: 0, opacity: 0 }}
			className={cn("overflow-clip", className)}
			initial={{ height: 0, opacity: 0 }}
			transition={reduced ? { duration: 0 } : transition}
		>
			<div ref={innerRef}>{children}</div>
		</m.div>
	);
}
