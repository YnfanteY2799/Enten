import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";

import type { SafeArea } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

import type { ReactNode } from "react";

type SetupBackgroundProps = {
	/** Card rect as fractions of the viewport — decorations stay clear of it. */
	safeArea?: SafeArea;
	paused?: boolean;
	className?: string;
};

/**
 * Full-screen night pond behind Setup. Always dark, even when the app base is light —
 * only the centre card follows the chosen theme.
 *
 * Trap: keep `safeArea` stable (default is fine). Live card bounds would re-layout
 * decorations on every height spring tick.
 *
 * @example
 * ```tsx
 * <SetupBackground />
 * ```
 */
export default function SetupBackground({ safeArea = DEFAULT_SAFE, paused = false, className }: SetupBackgroundProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	return (
		<div className={cn("pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#07090e]", className)} aria-hidden>
			<AsciiSharks
				grabbable={true}
				appColors={false}
				easterEgg={false}
				colorScheme="dark"
				interactive={false}
				safeArea={safeArea}
				decorations="medium"
				background="#07090e"
				className="size-full"
				variant="progressive"
				introAnimation={!reduce}
				paused={paused || reduce}
			/>
			{/* Radial well so card copy stays AA over the moving pond. */}
			<div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.2)_42%,transparent_70%)]" />
		</div>
	);
}
