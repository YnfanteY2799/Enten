import { MOTION_DURATION, MOTION_EASE_EXIT, MOTION_EASE_OUT, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import PaletteChrome from "@/components/ui/theme/PaletteChrome.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { ReactNode } from "react";
export type MiniAppProps = {
	palette: EntenPalette;
	mode: Mode;
	dark: boolean;
	oled?: boolean;
	/** `setup` shrinks the frame so it fits the Setup card. */
	density?: "default" | "setup";
	className?: string;
	/** Accessible name for the live preview region. */
	label: string;
};

/**
 * Live Appearance preview: a framed mini shell that cross-fades when palette, base, OLED or mode changes.
 *
 * @example
 * ```tsx
 * <MiniApp palette={palette} mode={mode} dark={resolvedDark} oled={oled} label="Live preview" />
 * ```
 */
export default function MiniApp({ palette, mode, dark, oled = false, density = "default", className, label }: MiniAppProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const sceneKey = `${palette}:${dark ? "dark" : "light"}:${oled ? "oled" : "std"}:${mode}`;
	const frameHeight =
		density === "setup" ? "relative h-32 overflow-hidden rounded-[17px] sm:h-36" : "relative h-44 overflow-hidden rounded-[17px] sm:h-52 xl:h-56";

	return (
		<div
			role="img"
			aria-label={label}
			className={cn(
				/* Outer 20 / pad 3 → inner chrome 17 (concentric). */
				"relative rounded-[20px] p-0.75",
				"bg-[color-mix(in_oklab,var(--foreground)_5%,var(--background))]",
				"shadow-[0_1px_0_color-mix(in_oklab,var(--foreground)_7%,transparent),0_12px_28px_-18px_color-mix(in_oklab,var(--foreground)_35%,transparent)]",
				"ring-1 ring-[color-mix(in_oklab,var(--foreground)_8%,transparent)]",
				className,
			)}
		>
			<div className={frameHeight}>
				<AnimatePresence mode="sync" initial={false}>
					<m.div
						key={sceneKey}
						initial={{ opacity: 0 }}
						className="absolute inset-0"
						exit={{ opacity: 0, transition: reduce ? REDUCED_FADE_EXIT : { duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT } }}
						animate={{ opacity: 1, transition: reduce ? REDUCED_FADE_ENTER : { duration: MOTION_DURATION.enterSoft, ease: MOTION_EASE_OUT } }}
					>
						<PaletteChrome palette={palette} mode={mode} dark={dark} oled={oled} density="preview" className="h-full w-full" />
					</m.div>
				</AnimatePresence>
			</div>
		</div>
	);
}
