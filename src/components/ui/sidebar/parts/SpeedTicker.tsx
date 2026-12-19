import { animate, m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { EASE_OUT_STRONG } from "../utils/motion.ts";
import { useEffect } from "react";

import type { ReactNode } from "react";

/**
 * Speed number that eases to its new value (RC-12's count-up), one decimal.
 * Reduced motion jumps straight there.
 *
 * @example
 * ```tsx
 * <SpeedTicker value={4.2} />
 * ```
 */
export default function SpeedTicker({ value }: { value: number }): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const tenths = useMotionValue<number>(Math.round(value * 10));
	const text = useTransform(tenths, (v: number): string => (v / 10).toFixed(1));

	// Functions
	function follow(): (() => void) | undefined {
		const target = Math.round(value * 10);
		if (reduce) {
			tenths.set(target);
			return;
		}
		const controls = animate(tenths, target, { duration: 0.4, ease: EASE_OUT_STRONG });
		return (): void => controls.stop();
	}

	// Effects
	useEffect(follow, [value, reduce, tenths]);

	return <m.span>{text}</m.span>;
}
