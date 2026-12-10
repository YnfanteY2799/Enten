import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import { EASE_OUT } from "../utils/motion.ts";

import type { ReactNode } from "react";

/**
 * Sun / moon glyph for the theme button with RC-12's "roll": the old icon rolls up and
 * out while the new one rolls in from below. The two icons share one grid cell, so
 * nothing needs `popLayout`. Reduced motion cross-fades.
 *
 * @example
 * ```tsx
 * <ThemeRollIcon theme={theme} />
 * ```
 */
export default function ThemeRollIcon({ theme }: { theme: "light" | "dark" }): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const Icon = theme === "dark" ? MoonIcon : SunIcon;
	const hidden = reduce ? { opacity: 0 } : { opacity: 0, y: 14, rotate: -60 };
	const gone = reduce ? { opacity: 0 } : { opacity: 0, y: -14, rotate: 60 };

	return (
		<span className="relative grid size-4.5 place-items-center overflow-hidden">
			<AnimatePresence initial={false}>
				<m.span
					key={theme}
					className="absolute inset-0 grid place-items-center"
					initial={hidden}
					animate={{ opacity: 1, y: 0, rotate: 0 }}
					exit={gone}
					transition={{ duration: 0.2, ease: EASE_OUT }}
				>
					<Icon className="size-4.5" />
				</m.span>
			</AnimatePresence>
		</span>
	);
}
