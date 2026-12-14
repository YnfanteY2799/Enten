import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { MoonIcon, SunIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

const TURN = { type: "spring", visualDuration: 0.5, bounce: 0.2 } as const;
const FADE = { duration: 0.16 } as const;

/**
 * Sun / moon glyph for the theme button. The old glyph turns away and shrinks while the new one
 * turns in from the same side, so the pair reads as one dial being turned (clockwise to the moon,
 * back to the sun). Both share one grid cell, so nothing needs `popLayout`; the page's circular reveal
 * grows from this button at the same moment. Reduced motion cross-fades.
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
	// The moon enters from -90deg and the sun leaves toward +90deg (clockwise); the sun returns from +90deg and the moon leaves toward -90deg.
	const away = reduce ? { opacity: 0 } : { opacity: 0, rotate: theme === "dark" ? -90 : 90, scale: 0.4 };

	return (
		<span className="relative grid size-4.5 place-items-center">
			<AnimatePresence initial={false}>
				<m.span
					key={theme}
					exit={away}
					initial={away}
					className="absolute inset-0 grid place-items-center"
					animate={{ opacity: 1, rotate: 0, scale: 1 }}
					transition={reduce ? FADE : { ...TURN, opacity: FADE }}
				>
					<Icon className="size-4.5" />
				</m.span>
			</AnimatePresence>
		</span>
	);
}
