import type { Transition } from "motion/react";

export const SWITCH_MOTIONS = ["throw", "bouncy", "snappy", "soft", "elastic", "slide", "none"] as const;

export type SwitchMotion = (typeof SWITCH_MOTIONS)[number];

export type SwitchMotionConfig = {
	/** Thumb travel spring / tween. */
	thumb: Transition;
	/** Press squash spring. */
	press: Transition;
	/** Track fill + icon fade. */
	track: Transition;
	/** Disabled shake duration. */
	shake: Transition;
	/** Thumb scaleX while held. */
	squishX: number;
	/** Thumb scaleY while held. */
	squishY: number;
	/** Whole control scale while held. */
	pressScale: number;
};

const INSTANT: Transition = { duration: 0 };

/** Default — bouncy throw with jelly press. */
const THROW: SwitchMotionConfig = {
	thumb: { type: "spring", duration: 0.42, bounce: 0.38 },
	press: { type: "spring", duration: 0.22, bounce: 0.45 },
	track: { type: "tween", duration: 0.18, ease: "easeOut" },
	shake: { duration: 0.35 },
	squishX: 1.4,
	squishY: 0.84,
	pressScale: 0.97,
};

/**
 * Hoppy settle — high bounce so the thumb overshoots and rings.
 * Distinct from `throw` (one weighty land) and `elastic` (stretchy press).
 */
const BOUNCY: SwitchMotionConfig = {
	thumb: { type: "spring", duration: 0.68, bounce: 0.72 },
	press: { type: "spring", duration: 0.34, bounce: 0.65 },
	track: { type: "tween", duration: 0.22, ease: "easeOut" },
	shake: { duration: 0.45 },
	squishX: 1.65,
	squishY: 0.72,
	pressScale: 0.93,
};

/** Short travel, almost no overshoot — dense UIs / serious apps. */
const SNAPPY: SwitchMotionConfig = {
	thumb: { type: "spring", duration: 0.22, bounce: 0.08 },
	press: { type: "spring", duration: 0.14, bounce: 0.12 },
	track: { type: "tween", duration: 0.12, ease: "easeOut" },
	shake: { duration: 0.22 },
	squishX: 1.18,
	squishY: 0.92,
	pressScale: 0.98,
};

/** Slow settle, soft squash — calm settings / onboarding. */
const SOFT: SwitchMotionConfig = {
	thumb: { type: "spring", duration: 0.55, bounce: 0.18 },
	press: { type: "spring", duration: 0.32, bounce: 0.22 },
	track: { type: "tween", duration: 0.28, ease: "easeInOut" },
	shake: { duration: 0.4 },
	squishX: 1.22,
	squishY: 0.9,
	pressScale: 0.985,
};

/** Playful overshoot — marketing / playful surfaces. */
const ELASTIC: SwitchMotionConfig = {
	thumb: { type: "spring", duration: 0.55, bounce: 0.62 },
	press: { type: "spring", duration: 0.28, bounce: 0.55 },
	track: { type: "tween", duration: 0.2, ease: "easeOut" },
	shake: { duration: 0.4 },
	squishX: 1.55,
	squishY: 0.78,
	pressScale: 0.95,
};

/** No spring — eased slide only. */
const SLIDE: SwitchMotionConfig = {
	thumb: { type: "tween", duration: 0.28, ease: [0.32, 0.72, 0, 1] },
	press: { type: "tween", duration: 0.16, ease: "easeOut" },
	track: { type: "tween", duration: 0.22, ease: "easeOut" },
	shake: { duration: 0.3 },
	squishX: 1.12,
	squishY: 0.94,
	pressScale: 0.99,
};

const NONE: SwitchMotionConfig = {
	thumb: INSTANT,
	press: INSTANT,
	track: INSTANT,
	shake: INSTANT,
	squishX: 1,
	squishY: 1,
	pressScale: 1,
};

export const SWITCH_MOTION: Record<SwitchMotion, SwitchMotionConfig> = {
	throw: THROW,
	bouncy: BOUNCY,
	snappy: SNAPPY,
	soft: SOFT,
	elastic: ELASTIC,
	slide: SLIDE,
	none: NONE,
};

export const DEFAULT_SWITCH_MOTION: SwitchMotion = "throw";
