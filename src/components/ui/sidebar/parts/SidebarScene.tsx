import SeasonalLayer from "../../animated/backgrounds/seasonal/index.tsx";
import { EXPANDED_WIDTH } from "../utils/collapse.ts";
import { AnimatePresence, m } from "motion/react";
import { EASE_OUT_STRONG } from "../utils/motion.ts";
import { EASE_OUT } from "@/utils/consts/ease.ts";
import { useEffect, useRef } from "react";

import type { Hemisphere, SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { Variants } from "motion/react";
import type { ReactNode } from "react";

type SidebarSceneProps = { season: SceneTheme | null; ready: boolean; reduce: boolean; hemisphere: Hemisphere; hour?: number | null };
type FadeCustom = { instant: boolean; first: boolean; reduce: boolean };

/** Scene to scene: the incoming layer fades in over the outgoing one, which lingers a beat so the pair never dips to blank. */
const SWAP_S = 0.7;
const FIRST_S = 0.4;
const REDUCED_S = 0.16;

function fade({ instant, first, reduce }: FadeCustom, delay = 0): { duration: number; ease: typeof EASE_OUT | typeof EASE_OUT_STRONG; delay: number } {
	if (instant) return { duration: 0, ease: EASE_OUT_STRONG, delay: 0 };
	if (reduce) return { duration: REDUCED_S, ease: EASE_OUT_STRONG, delay: 0 };
	return first ? { duration: FIRST_S, ease: EASE_OUT_STRONG, delay: 0 } : { duration: SWAP_S, ease: EASE_OUT, delay };
}

const LAYER_VARIANTS: Variants = {
	enter: { opacity: 0 },
	center: (c: FadeCustom) => ({ opacity: 1, transition: fade(c) }),
	exit: (c: FadeCustom) => ({ opacity: 0, transition: fade(c, 0.12) }),
};

/**
 * Seasonal canvas backdrop; fades in once the entrance is done (or disabled) and a scene is active.
 * When the scene changes (palette, scene preference, season) both layers stay mounted while they cross-fade, instead of
 * one canvas re-initialising in a single frame. Inside a root View Transition (`html.theme-switching`, a palette change)
 * the swap is instant: the transition already dissolves old into new, and a layer fading in from 0 would be captured blank.
 * A scene id that stays the same keeps its layer, so only the colours move.
 */
export default function SidebarScene({ season, ready, reduce, hemisphere, hour }: SidebarSceneProps): ReactNode {
	// Refs
	const shown = useRef<boolean>(false);

	// Constants
	const visible = season !== null && ready;
	const instant = typeof document !== "undefined" && document.documentElement.classList.contains("theme-switching");
	const custom: FadeCustom = { instant, first: !shown.current, reduce };

	// Effects
	useEffect(() => {
		shown.current = visible;
	}, [visible]);

	return (
		<AnimatePresence custom={custom}>
			{season && ready && (
				<m.div
					key={season.id}
					custom={custom}
					exit="exit"
					animate="center"
					variants={LAYER_VARIANTS}
					style={{ width: EXPANDED_WIDTH }}
					initial={instant ? false : "enter"}
					className="pointer-events-none absolute inset-y-0 left-0 z-1 overflow-hidden"
				>
					<SeasonalLayer className="block h-full w-full" hemisphere={hemisphere} reducedMotion={reduce} id={season.id} hour={hour} enabled />
				</m.div>
			)}
		</AnimatePresence>
	);
}
