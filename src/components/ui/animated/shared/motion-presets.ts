/**
 * Soft-spatial motion vocabulary — shared easings, springs, durations, and scale floors.
 *
 * Families own geometry (offsets, stagger, layout morph) in their `*-motion.ts` files;
 * they should import physics from here instead of inventing local spring numbers.
 */
export const MOTION_PRESETS = ["fade", "bounce", "none", "subtle", "pop", "slide", "blur", "snappy", "scale", "spring", "morph", "lift"] as const;

export type MotionPreset = (typeof MOTION_PRESETS)[number];

export const DEFAULT_MOTION_PRESET: MotionPreset = "fade";

/** Strong ease-out — snappy enter / press feedback. */
export const MOTION_EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** Soft enter — smooth decel for opacity + subtle scale. */
export const MOTION_EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;

/** Exit dismiss — sharper than enter (asymmetric timing). */
export const MOTION_EASE_EXIT = [0.4, 0, 0.2, 1] as const;

/** Reduced motion = fewer and gentler, not zero: opacity-only fades. */
export const REDUCED_FADE_ENTER = { duration: 0.12, ease: MOTION_EASE_SMOOTH } as const;
export const REDUCED_FADE_EXIT = { duration: 0.09, ease: MOTION_EASE_EXIT } as const;

/** Spatial slides / sheets — iOS drawer curve (confident settle, no rubber-band). */
export const MOTION_EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

/** Item / row dismiss — slightly sharper than shell. */
export const MOTION_ITEM_EXIT_EASE = MOTION_EASE_EXIT;

/** Closed-phase nudge toward trigger (menus + popovers). */
export const MOTION_SHELL_OFFSET_PX = 2;

/** Max staggered reveal rows for FormStepper item reveal. */
export const DEFAULT_DROPDOWN_STAGGER_ITEM_LIMIT = 8;

/** Soft-spatial duration band (seconds). */
export const MOTION_DURATION = {
	/** Shell / menu exit */
	exitQuick: 0.12,
	/** Soft shell / modal exit */
	exit: 0.16,
	/** Everyday shell enter (menus, popovers) */
	enter: 0.24,
	/** Soft shell enter (lift, morph) */
	enterSoft: 0.28,
	/** Sheet / drawer close */
	sheetClose: 0.28,
	/** Sheet / drawer open */
	sheetOpen: 0.4,
} as const;

/** Scale floors — never animate from nothing. */
export const MOTION_SCALE = {
	/** Everyday menus / popovers closed */
	menu: 0.96,
	/** Soft modal / fade closed */
	modal: 0.97,
	/** Softened spring presets (pop / morph) closed floor */
	spring: 0.9,
	/** Bounce closed — lower so overshoot reads against soft-spatial peers */
	bounce: 0.84,
	/** Absolute minimum for any spring shell */
	springFloor: 0.82,
} as const;

type SoftSpring = {
	restSpeed?: number;
	stiffness: number;
	restDelta: number;
	damping: number;
	type: "spring";
	mass: number;
};

/** Everyday enter — fade / scale / lift / subtle / spring. */
export const SPRING_SOFT = {
	restDelta: 0.001,
	type: "spring",
	stiffness: 340,
	damping: 38,
	mass: 0.9,
} as const satisfies SoftSpring;

/** Soft pop — light overshoot, still soft-spatial. */
export const SPRING_POP = {
	restDelta: 0.001,
	type: "spring",
	stiffness: 480,
	damping: 26,
	mass: 0.62,
} as const satisfies SoftSpring;

/**
 * True bounce — visible overshoot + settle.
 * Soft-spatial is the house style; this preset is the deliberate delight outlier.
 */
export const SPRING_BOUNCE = {
	restDelta: 0.001,
	restSpeed: 0.001,
	type: "spring",
	stiffness: 520,
	damping: 18,
	mass: 0.55,
} as const satisfies SoftSpring;

/** Morph / layout expand — responsive settle without bounce. */
export const SPRING_MORPH = {
	restDelta: 0.001,
	restSpeed: 0.001,
	type: "spring",
	stiffness: 360,
	damping: 40,
	mass: 0.55,
} as const satisfies SoftSpring;

/** Shared-layout glides — pills, indicators, panel morph. */
export const SPRING_LAYOUT = {
	restDelta: 0.001,
	type: "spring",
	stiffness: 320,
	damping: 36,
	mass: 0.7,
} as const satisfies SoftSpring;

/** Spatial slide / sheet travel — duration tween, not spring overshoot. */
export const SPRING_SPATIAL = {
	duration: MOTION_DURATION.sheetOpen,
	ease: MOTION_EASE_DRAWER,
	type: "tween",
} as const;

/** Spatial close — shorter than open. */
export const SPRING_SPATIAL_CLOSE = {
	duration: MOTION_DURATION.sheetClose,
	ease: MOTION_EASE_DRAWER,
	type: "tween",
} as const;

/** Snappy alert-style spring — minimal travel, soft settle. */
export const SPRING_SNAPPY = {
	restDelta: 0.001,
	type: "spring",
	stiffness: 480,
	damping: 36,
	mass: 0.7,
} as const satisfies SoftSpring;
