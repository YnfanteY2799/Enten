import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { useState, type ReactNode } from "react";

/**
 * A number that rolls to the next one: up when it grows, down when it shrinks.
 *
 * @example
 * ```tsx
 * <Rolling value={done} />
 * ```
 */
export default function Rolling({ value }: { value: number }): ReactNode {
	// State
	const [last, setLast] = useState<{ value: number; up: boolean }>({ value, up: true });

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const up = last.value === value ? last.up : value > last.value;
	if (last.value !== value) setLast({ value, up });

	if (reduce) return value;
	return (
		<span className="relative inline-flex overflow-clip [overflow-clip-margin:2px]">
			<AnimatePresence initial={false} mode="popLayout">
				<m.span
					key={value}
					animate={{ y: 0, opacity: 1 }}
					exit={{ y: up ? "-90%" : "90%", opacity: 0 }}
					initial={{ y: up ? "90%" : "-90%", opacity: 0 }}
					transition={{ duration: 0.26, ease: MOTION_EASE_OUT }}
				>
					{value}
				</m.span>
			</AnimatePresence>
		</span>
	);
}
