import { MOTION_EASE_EXIT, MOTION_EASE_SMOOTH, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useOutlet } from "react-router";
import { idFromPath } from "../utils/layoutMode.ts";

import type { Transition, Variants } from "motion/react";

/** Shell rail order — travel sign follows this, not the URL string. */
const ROUTE_RANK: Record<string, number> = { home: 0, sources: 1, settings: 2 };

const ENTER_TRANSITION: Transition = {
	opacity: { duration: 0.34, ease: MOTION_EASE_SMOOTH },
	filter: { duration: 0.5, ease: MOTION_EASE_SMOOTH },
	x: { type: "spring", stiffness: 320, damping: 34, mass: 0.82 },
	y: { type: "spring", stiffness: 300, damping: 32, mass: 0.85 },
	scale: { type: "spring", stiffness: 340, damping: 30, mass: 0.78 },
	rotate: { type: "spring", stiffness: 280, damping: 28, mass: 0.7 },
};

const EXIT_TRANSITION: Transition = {
	opacity: { duration: 0.24, ease: MOTION_EASE_EXIT },
	filter: { duration: 0.26, ease: MOTION_EASE_EXIT },
	x: { duration: 0.28, ease: MOTION_EASE_EXIT },
	y: { duration: 0.28, ease: MOTION_EASE_EXIT },
	scale: { duration: 0.28, ease: MOTION_EASE_EXIT },
	rotate: { duration: 0.26, ease: MOTION_EASE_EXIT },
};

const PAGE_VARIANTS: Variants = {
	initial: (direction: number) => ({
		opacity: 0,
		x: direction * 14,
		y: direction * 22,
		scale: 0.978,
		rotate: direction * -0.55,
		filter: "blur(18px)",
	}),
	animate: {
		x: 0,
		y: 0,
		scale: 1,
		rotate: 0,
		opacity: 1,
		filter: "blur(0px)",
		transition: ENTER_TRANSITION,
		transitionEnd: { filter: "none" },
	},
	exit: (direction: number) => ({
		opacity: 0,
		scale: 1.015,
		x: direction * -10,
		y: direction * -16,
		filter: "blur(14px)",
		rotate: direction * 0.4,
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
 * x/y/scale give the settle; `transitionEnd.filter: "none"` drops the filter
 * containing block so nested `backdrop-filter` can still sample Ambient.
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
		<AnimatePresence mode="wait" initial={false} custom={direction}>
			<m.div
				key={location.pathname}
				custom={direction}
				initial="initial"
				animate="animate"
				exit="exit"
				variants={reduce ? PAGE_REDUCED : PAGE_VARIANTS}
				className="min-h-full origin-center"
			>
				<ResetMainScroll />
				<Suspense fallback={null}>{outlet}</Suspense>
			</m.div>
		</AnimatePresence>
	);
}
