import { animate, m, useMotionValue, type AnimationPlaybackControls } from "motion/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

import type { IndicatorBox } from "./utils.ts";

type StretchIndicatorProps = {
	box: IndicatorBox;
	/** The tab `box` is the box of. */
	tab: string;
	motionOn: boolean;
	className?: string;
};

type Line = { x: number; width: number };

const SECONDS = 0.44;

/**
 * The line under horizontal tabs: it reaches from the old tab to the new one, then lets go of the old one.
 *
 * Trap: it only stretches when the tab changes. A tab that grows, a window that is resized and a list that scrolls just move it along.
 *
 * Trap: a second press starts from where the line is now, so it never waits for the first.
 */
export default function StretchIndicator({ box, tab, motionOn, className }: StretchIndicatorProps): ReactNode {
	// Refs
	const runRef = useRef<AnimationPlaybackControls | null>(null);
	/** Where the line is drawn, halfway too. */
	const nowRef = useRef<Line>({ x: box.x, width: box.width });
	const tabRef = useRef<string>(tab);

	// Hooks
	const transform = useMotionValue("none");

	// Constants
	const { x, y, width, height } = box;

	// Effects
	useLayoutEffect(() => {
		const draw = (line: Line): void => {
			nowRef.current = line;
			transform.set(`translate(${line.x}px, ${y}px) scaleX(${width > 0 ? line.width / width : 1})`);
		};
		const changed = tabRef.current !== tab;
		const running = runRef.current !== null;
		tabRef.current = tab;
		runRef.current?.stop();
		runRef.current = null;
		if (!motionOn || (!changed && !running)) {
			draw({ x, width });
			return;
		}
		const from = nowRef.current;
		const left = Math.min(from.x, x);
		const right = Math.max(from.x + from.width, x + width);
		// Its two ends move one after the other: the one in front goes first.
		const ahead = x > from.x;
		runRef.current = animate(0, 1, {
			duration: changed ? SECONDS : SECONDS / 2,
			ease: "linear",
			onUpdate: (t) => {
				const first = 1 - (1 - Math.min(1, t / 0.5)) ** 3;
				const late = Math.max(0, (t - 0.3) / 0.7);
				const last = 1 - (1 - late) ** 3 * Math.cos(late * 2.4);
				const [start, end] = ahead ? [last, first] : [first, last];
				const lineLeft = from.x + (x - from.x) * start;
				const lineRight = from.x + from.width + (x + width - from.x - from.width) * end;
				const within = { x: Math.max(left - 6, lineLeft), right: Math.min(right + 6, lineRight) };
				draw({ x: within.x, width: Math.max(4, within.right - within.x) });
			},
			onComplete: () => {
				runRef.current = null;
				draw({ x, width });
			},
		});
	}, [x, y, width, tab, motionOn, transform]);

	useLayoutEffect(() => (): void => runRef.current?.stop(), []);

	return (
		<m.span
			aria-hidden
			style={{ width, height, transform, originX: 0 }}
			className={cn("pointer-events-none absolute top-0 left-0 z-0 bg-primary", className)}
		/>
	);
}
