import { MOTION_EASE_EXIT, MOTION_EASE_SMOOTH, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { UNSAFE_LocationContext as LocationContext, useLocation, useMatches, useNavigationType, useOutlet } from "react-router";
import { preloadPage } from "@/utils/functions/pageCode.ts";
import { idFromPath } from "@/utils/functions/helpers.ts";

import type { Transition, Variants } from "motion/react";

/** Shell rail order — travel sign follows this, not the URL string. */
const ROUTE_RANK: Record<string, number> = { home: 0, sources: 1, settings: 2 };

const ENTER_TRANSITION: Transition = {
	opacity: { duration: 0.34, ease: MOTION_EASE_SMOOTH },
	// ponytail: no `x` — horizontal travel opens a left gutter that reads as a second sidebar over Ambient.
	y: { type: "spring", stiffness: 300, damping: 32, mass: 0.85 },
	scale: { type: "spring", stiffness: 340, damping: 30, mass: 0.78 },
};

const EXIT_TRANSITION: Transition = {
	opacity: { duration: 0.24, ease: MOTION_EASE_EXIT },
	y: { duration: 0.28, ease: MOTION_EASE_EXIT },
	scale: { duration: 0.28, ease: MOTION_EASE_EXIT },
};

const PAGE_VARIANTS: Variants = {
	initial: (direction: number) => ({
		opacity: 0,
		y: direction * 22,
		scale: 0.978,
	}),
	animate: {
		y: 0,
		scale: 1,
		opacity: 1,
		transition: ENTER_TRANSITION,
	},
	exit: (direction: number) => ({
		opacity: 0,
		scale: 1.015,
		y: direction * -16,
		transition: EXIT_TRANSITION,
	}),
};

const PAGE_REDUCED: Variants = {
	initial: { opacity: 0 },
	animate: { opacity: 1, transition: REDUCED_FADE_ENTER },
	exit: { opacity: 0, transition: REDUCED_FADE_EXIT },
};

/** The next chapter takes the place of the one before it: the reader stays, and nothing goes out and comes in. */
function stageOf(path: string): string {
	return path.startsWith("/Read/") ? "/Read" : path;
}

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
 * Soft crossfade between shell routes (`Home` ↔ `Sources` ↔ `Settings`).
 *
 * Why no blur: a page is the whole window, and blur never covers that (D-60 c); a pre-blurred copy of a page would mount it twice.
 *
 * Trap: `AnimatePresence` must key a motion node directly — a plain wrapper
 * never finishes exit, so `mode="wait"` leaves the main column blank.
 * `custom` on Presence + the stage so exit keeps the travel sign. Springs on
 * y/scale give the settle.
 * Clip the stage so the scale cannot flash a scrollbar gutter on `#enten-main`.
 *
 * Trap: a page keeps the address it was opened with while it leaves. `AnimatePresence` draws the leaving stage from its last
 * element, and the address is given inside that element, so the page under it does not hear of the next one. Without that every
 * part of it that reads the address was drawn once more, with an address that is not its own, for a page about to go.
 *
 * Trap: the next page is drawn after the fade, but its code is asked for at once (`preloadPage`), so a first visit does not wait twice.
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
	const navigationType = useNavigationType();
	const matches = useMatches();
	const outlet = useOutlet();
	const reduce = Boolean(useReducedMotion());

	// Memoized Constants
	const address = useMemo(() => ({ location, navigationType }), [location, navigationType]);

	// Constants — travel sign for Presence exit; derive from last committed snapshot (no render writes).
	const prevPath = travelRef.current.path;
	const direction: 1 | -1 = prevPath !== null && prevPath !== location.pathname ? routeDirection(prevPath, location.pathname) : travelRef.current.direction;

	// Effects
	useEffect(() => {
		travelRef.current = { path: location.pathname, direction };
	}, [location.pathname, direction]);

	useEffect(() => {
		for (const { handle } of matches) preloadPage(handle);
	}, [matches]);

	return (
		// Clip scale paint so it does not expand `#enten-main` scroll overflow mid-route.
		<div className="min-h-full overflow-clip">
			<AnimatePresence mode="wait" initial={false} custom={direction}>
				<m.div
					key={stageOf(location.pathname)}
					custom={direction}
					initial="initial"
					animate="animate"
					exit="exit"
					variants={reduce ? PAGE_REDUCED : PAGE_VARIANTS}
					className="min-h-full origin-top"
				>
					<LocationContext.Provider value={address}>
						<ResetMainScroll />
						<Suspense fallback={null}>{outlet}</Suspense>
					</LocationContext.Provider>
				</m.div>
			</AnimatePresence>
		</div>
	);
}
