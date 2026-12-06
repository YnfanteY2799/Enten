/**
 * Motion tokens for the Enten sidebar, from Emil Kowalski's animation standards.
 * Enter/exit uses the strong ease-out; on-screen morphs use the strong ease-in-out.
 * Frequent UI (hover, press, keyboard, ⌘B) stays under 300ms. Keyboard collapse
 * is instant. Pointer collapse is a decorative 300–520ms preset choreography.
 * Rail flyouts open often, so they stay under ~250ms: a short spring in, a faster
 * fade out. Other decorative moments (mode morph, badge pops) are slower so they
 * can be seen; entrances run 400–900ms.
 */

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

/** Cubic-bezier forms of the motion easings, if a non-motion consumer needs the literal. */
export const EASE_OUT_CSS = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_IN_OUT_CSS = "cubic-bezier(0.77, 0, 0.175, 1)";

export const DURATION = {
	/** Button press feedback */
	press: 0.14,
	/** Tooltips and the label fade on expand */
	tooltip: 0.16,
	/** Hashira and mode-pill morphs (on-screen, perceptible) */
	morph: 0.32,
	/** Leading goo blob */
	goo: 0.36,
	/** Trailing goo blob */
	gooLag: 0.44,
	/** Pointer collapse fallback when a preset has no spring of its own. Keyboard is instant. */
	collapse: 0.42,
	/** Transfer ring, progress updates */
	progress: 0.24,
} as const;

export const MS = {
	press: 140,
	tooltip: 160,
	morph: 320,
	goo: 360,
	gooLag: 440,
	collapse: 420,
	progress: 240,
	/** Delay before the first collapsed-rail flyout opens. Adjacent ones skip this. */
	firstFlyoutDelay: 180,
	adjacentFlyoutDelay: 0,
	/** Stay in the "adjacent" train after the last flyout closes. */
	flyoutTrainMs: 400,
	flyoutCloseDelay: 100,
} as const;

/** Popovers start here, never at scale(0). */
export const SCALE_IN = 0.94;
export const PRESS_SCALE = 0.97;

export const SIDEBAR_WIDTH = { expanded: 248, collapsed: 76 } as const;

/** Rail flyout card: enters, moves and resizes on one spring so swapping items feels like one surface. */
export const FLYOUT_SPRING = { type: "spring", visualDuration: 0.22, bounce: 0.14 } as const;

/** Exit is quicker than entry and never waits on the spring, so a fast mouse-out never lags. */
export const FLYOUT_EXIT = { duration: 0.12, ease: EASE_OUT } as const;

/** Reduced motion and keyboard opens: opacity only. */
export const FLYOUT_FADE = { duration: 0.14, ease: EASE_OUT } as const;

/** Row stagger inside a flyout. Capped so a long list never takes longer than a short one. */
export const FLYOUT_ROW = { lead: 0.03, step: 0.025, cap: 4, duration: 0.14 } as const;
