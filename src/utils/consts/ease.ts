/**
 * App-wide easing / spring primitives.
 * Soft-spatial values stay aligned with `@/components/ui/animated/shared/motion-presets`.
 */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** Slightly softer landing than EASE_OUT; the sidebar, lock screen and PIN pad use it. */
export const EASE_OUT_STRONG = [0.23, 1, 0.32, 1] as const;
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

/** CSS string form of EASE_OUT for inline style transitions. */
export const EASE_OUT_CSS = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Press feedback on buttons and other tappable surfaces. */
export const SPRING_PRESS = {
	type: "spring",
	stiffness: 480,
	damping: 34,
	mass: 0.65,
} as const;

/** Content swaps — label/icon slots trading places inside a control. */
export const SPRING_SWAP = {
	type: "spring",
	stiffness: 400,
	damping: 34,
	mass: 0.65,
} as const;

/** Overlay panel entrances — soft-spatial settle (matches SPRING_SOFT). */
export const SPRING_PANEL = {
	type: "spring",
	stiffness: 340,
	damping: 38,
	mass: 0.9,
} as const;

/** Shared-layout glides — pills, indicators and panels morphing between positions. */
export const SPRING_LAYOUT = {
	type: "spring",
	stiffness: 320,
	damping: 36,
	mass: 0.7,
} as const;

/** Cursor-follow physics for decorative mouse tracking (magnetic, tilt, dock). */
export const SPRING_MOUSE = {
	stiffness: 180,
	damping: 22,
	mass: 0.4,
} as const;
