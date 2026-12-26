import { useMotionValue, useReducedMotion, useSpring, useTransform, type MotionStyle } from "motion/react";

import type { PointerEvent } from "react";

const SPRING = { stiffness: 220, damping: 20, mass: 0.6 } as const;

export type Tilt = {
	/** For the card, which holds still: what leans must not move away from the pointer that leans it. */
	on: { onPointerMove: (event: PointerEvent<HTMLElement>) => void; onPointerLeave: () => void };
	/** For what leans. */
	lean: MotionStyle;
	/** For the light on it. */
	light: MotionStyle;
};

/**
 * A card that leans toward the pointer, with a light that follows it. A finger does not lean it, and nothing does under reduced motion.
 *
 * @example
 * ```tsx
 * const { on, lean, light } = useTilt();
 * return <a {...on}><m.span style={lean}>…<m.span style={light} /></m.span></a>;
 * ```
 */
export default function useTilt(): Tilt {
	// Hooks
	const reduced = Boolean(useReducedMotion());
	/** From the middle, -0.5 to 0.5. */
	const toX = useMotionValue(0);
	const toY = useMotionValue(0);
	const x = useSpring(toX, SPRING);
	const y = useSpring(toY, SPRING);
	const rotateY = useTransform(x, (at) => at * 26);
	const rotateX = useTransform(y, (at) => at * -20);
	const lightX = useTransform(x, (at) => `${at * 60}%`);
	const lightY = useTransform(y, (at) => `${at * 60}%`);

	// Functions
	function onPointerMove(event: PointerEvent<HTMLElement>): void {
		if (reduced || event.pointerType === "touch") return;
		const box = event.currentTarget.getBoundingClientRect();
		toX.set((event.clientX - box.left) / box.width - 0.5);
		toY.set((event.clientY - box.top) / box.height - 0.5);
	}

	function onPointerLeave(): void {
		toX.set(0);
		toY.set(0);
	}

	return {
		on: { onPointerMove, onPointerLeave },
		lean: { rotateX, rotateY, transformPerspective: 800 },
		light: { x: lightX, y: lightY },
	};
}
