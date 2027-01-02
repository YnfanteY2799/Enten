import { m, useReducedMotion, type Transition } from "motion/react";
import { useRef, type HTMLAttributes, type ReactNode } from "react";
import { setGliding } from "../utils/motion.ts";

const BOXES = { div: m.div, li: m.li, p: m.p } as const;
const AT_ONCE: Transition = { duration: 0 };

type FoldBoxProps = Pick<HTMLAttributes<HTMLElement>, "role" | "aria-label" | "onKeyDown" | "onFocus"> & {
	as?: keyof typeof BOXES;
	/** It is there at once, and does not open. */
	still?: boolean;
	transition: Transition;
	/** How it closes, inside `AnimatePresence`. Without it, it is gone at once, and nothing around it waits for it. */
	leave?: Transition;
	/** It has to clip (`overflow-clip` or `overflow-hidden`). */
	className: string;
	children: ReactNode;
};

/**
 * What opens from nothing and closes to nothing, and moves what is below it along: a row, a question, a line with an error. With reduced
 * motion it is there, or gone, at once.
 *
 * Why it animates the height, which the browser lays out again in each frame: what is below has to make room, and a layout animation or a
 * scale squashes the text and the dither canvases. Measured on 1 Jan 2027 with 500 series on the shelf: 0.4 to 1.2 ms of a frame of 16.7 ms.
 *
 * @example
 * ```tsx
 * <AnimatePresence initial={false}>
 *   {error && <FoldBox key="error" transition={QUICK} leave={QUICK} className="overflow-clip">{error}</FoldBox>}
 * </AnimatePresence>
 * ```
 */
export default function FoldBox({ as = "div", still = false, transition, leave, children, ...rest }: FoldBoxProps): ReactNode {
	// Refs
	const boxRef = useRef<HTMLElement | null>(null);

	// Hooks
	const reduced = Boolean(useReducedMotion());

	// Constants
	const MotionBox = BOXES[as];

	return (
		<MotionBox
			{...rest}
			ref={(node: HTMLElement | null): void => {
				boxRef.current = node;
			}}
			onAnimationStart={(): void => setGliding(boxRef.current, true)}
			onAnimationComplete={(): void => setGliding(boxRef.current, false)}
			initial={still || reduced ? false : { height: 0, opacity: 0 }}
			// The height is meant: see above.
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			animate={{ height: "auto", opacity: 1 }}
			exit={leave && { height: 0, opacity: 0, transition: reduced ? AT_ONCE : leave }}
			transition={reduced ? AT_ONCE : transition}
		>
			{children}
		</MotionBox>
	);
}
