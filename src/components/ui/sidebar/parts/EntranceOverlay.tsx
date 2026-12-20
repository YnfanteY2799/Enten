import { m } from "motion/react";
import { ENTER_INK, ENTER_KATANA, ENTER_NEON, ENTER_SHOJI, ENTER_SLASH } from "../utils/chrome.ts";
import { EASE_OUT_STRONG } from "../utils/motion.ts";
import { useEntrance } from "../utils/entrance.ts";

import type { ReactNode } from "react";

/**
 * One-shot entrance masks. Transform and opacity only — no filter blur, no
 * animating clip-path — so the compositor can keep 60fps even when CPU is
 * throttled. Hidden after the entrance completes or under reduced motion.
 *
 * Trap: must stay hook-light and unmount itself once `done` is true so it
 * cannot replay on collapse or theme changes.
 *
 * @example
 * ```tsx
 * <EntranceOverlay />
 * ```
 */
export default function EntranceOverlay(): ReactNode {
	// Hooks
	const { enabled, inView, done, reduce, preset, timing } = useEntrance();

	if (!enabled || reduce || done || !inView) return null;

	switch (preset) {
		case "ink":
			return (
				<m.div
					aria-hidden
					className={ENTER_INK}
					initial={{ x: "0%" }}
					animate={{ x: "108%" }}
					transition={{ duration: timing.plate.duration, ease: EASE_OUT_STRONG }}
				/>
			);
		case "shoji":
			return (
				<m.div
					aria-hidden
					className={ENTER_SHOJI}
					initial={{ opacity: 0.55, x: "-8%" }}
					animate={{ opacity: 0, x: "0%" }}
					transition={{ duration: timing.plate.duration, ease: EASE_OUT_STRONG, delay: 0.08 }}
				/>
			);
		case "katana":
			return (
				<>
					<m.div
						aria-hidden
						className={ENTER_KATANA}
						initial={{ x: "-8%", y: "-4%", skewX: -28 }}
						animate={{ x: "130%", y: "18%", skewX: -28 }}
						transition={{ duration: 0.48, ease: EASE_OUT_STRONG }}
					/>
					<m.div
						aria-hidden
						className={ENTER_SLASH}
						initial={{ x: "-30%", opacity: 0, skewX: -28 }}
						animate={{ x: "140%", opacity: [0, 1, 1, 0], skewX: -28 }}
						transition={{ duration: 0.48 * 0.85, ease: EASE_OUT_STRONG, times: [0, 0.16, 0.7, 1] }}
					/>
				</>
			);
		case "neon":
			return (
				<m.div
					aria-hidden
					className={ENTER_NEON}
					initial={{ opacity: 0 }}
					animate={{ opacity: [0, 0.55, 0.12, 0] }}
					transition={{ duration: timing.plate.duration, ease: EASE_OUT_STRONG, times: [0, 0.22, 0.5, 1] }}
				/>
			);
		default:
			return null;
	}
}
