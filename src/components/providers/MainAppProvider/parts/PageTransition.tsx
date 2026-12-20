import { MOTION_EASE_EXIT, MOTION_EASE_SMOOTH, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useOutlet } from "react-router";
import { idFromPath } from "@/utils/functions/helpers.ts";

import type { Transition, Variants } from "motion/react";

/** Shell rail order — travel sign follows this, not the URL string. */
const ROUTE_RANK: Record<string, number> = { home: 0, sources: 1, settings: 2 };

const ENTER_TRANSITION: Transition = {
	opacity: { duration: 0.34, ease: MOTION_EASE_SMOOTH },
	filter: { duration: 0.5, ease: MOTION_EASE_SMOOTH },
	// ponytail: no `x` — horizontal travel opens a left gutter that reads as a second sidebar over Ambient.
	y: { type: "spring", stiffness: 300, damping: 32, mass: 0.85 },
	scale: { type: "spring", stiffness: 340, damping: 30, mass: 0.78 },
};

const EXIT_TRANSITION: Transition = {
	opacity: { duration: 0.24, ease: MOTION_EASE_EXIT },
	filter: { duration: 0.26, ease: MOTION_EASE_EXIT },
	y: { duration: 0.28, ease: MOTION_EASE_EXIT },
	scale: { duration: 0.28, ease: MOTION_EASE_EXIT },
};

const PAGE_VARIANTS: Variants = {
	initial: (direction: number) => ({
		opacity: 0,
		y: direction * 22,
		scale: 0.978,
		filter: "blur(18px)",
	}),
	animate: {
		y: 0,
		scale: 1,
		opacity: 1,
		filter: "blur(0px)",
		transition: ENTER_TRANSITION,
		transitionEnd: { filter: "none" },
	},
	exit: (direction: number) => ({
		opacity: 0,
		scale: 1.015,
		y: direction * -16,
		filter: "blur(14px)",
		transition: EXIT_TRANSITION,
	}),
};

const PAGE_REDUCED: Variants = {
	initial: { opacity: 0 },
	animate: { opacity: 1, transition: REDUCED_FADE_ENTER },
	exit: { opacity: 0, transition: REDUCED_FADE_EXIT },
};

function routeDirection(fromPath: string, toPath: string): 1 | -1 {
	const from = ROUTE_RANK[idFromPath(fromPath).toLowerCase()] ?? 0;
	const to = ROUTE_RANK[idFromPath(toPath).toLowerCase()] ?? 0;
	return to >= from ? 1 : -1;
}

/** Remounts with the keyed page stage so empty-deps scroll reset stays correct. */
function ResetMainScroll(): null {
	// Effects
	useEffect(() => {
		document.getElementById("enten-main")?.scrollTo({ top: 0, left: 0, behavior: "instant" });
	}, []);

	return null;
}

/**
 * Soft blur crossfade between shell routes (`Home` ↔ `Sources` ↔ `Settings`).
 *
 * Trap: `AnimatePresence` must key a motion node directly — a plain wrapper
 * never finishes exit, so `mode="wait"` leaves the main column blank.
 * `custom` on Presence + the stage so exit keeps the travel sign. Springs on
 * y/scale give the settle; `transitionEnd.filter: "none"` drops the filter
 * containing block so nested `backdrop-filter` can still sample Ambient.
 * Clip the stage so blur/scale ink cannot flash a scrollbar gutter on `#enten-main`.
 *
 * @example
 * ```tsx
 * <main>
 *   <PageTransition />
 * </main>
 * ```
 */
export default function PageTransition(): ReactNode {
	// Refs — path/direction snapshot; read in render, write only after commit.
	const travelRef = useRef<{ path: string | null; direction: 1 | -1 }>({ path: null, direction: 1 });

	// Hooks
	const location = useLocation();
	const outlet = useOutlet();
	const reduce = Boolean(useReducedMotion());

	// Constants — travel sign for Presence exit; derive from last committed snapshot (no render writes).
	const prevPath = travelRef.current.path;
	const direction: 1 | -1 =
		prevPath !== null && prevPath !== location.pathname ? routeDirection(prevPath, location.pathname) : travelRef.current.direction;

	// Effects
	useEffect(() => {
		travelRef.current = { path: location.pathname, direction };
	}, [location.pathname, direction]);

	return (
		// Clip filter/scale paint so it does not expand `#enten-main` scroll overflow mid-route.
		<div className="min-h-full overflow-clip">
			<AnimatePresence mode="wait" initial={false} custom={direction}>
				<m.div
					key={location.pathname}
					custom={direction}
					initial="initial"
					animate="animate"
					exit="exit"
					variants={reduce ? PAGE_REDUCED : PAGE_VARIANTS}
					className="min-h-full origin-top"
				>
					<ResetMainScroll />
					<Suspense fallback={null}>{outlet}</Suspense>
				</m.div>
			</AnimatePresence>
		</div>
	);
}
