import type { EntenArt } from "./enten-icon-art.ts";
import type { EntenIconVariant } from "./parts/variant-context.ts";
import { addBreakLoop, type BreakLoopOptions } from "./enten-icon-break-loop.ts";
import { SCENIC_DURATION, getScenicBlankPose, getScenicPoseAt } from "./enten-icon-entrance-scenic.ts";
import { getPrintLoop, getUkiyoeBlankPose, getUkiyoePoseAt, UKIYOE_DURATION, VARIANT_PRINT_POSE } from "./enten-icon-entrance-ukiyoe.ts";
import { BLANK_POSE, getSimplePoseAt, INTRO_DURATION, SETTLED_POSE, type Pose, type TimelineOptions } from "./enten-icon-motion.ts";

/**
 * Which intro plays when the icon starts:
 * - `simple`: the circle paints on clockwise, then the katana is drawn on with a slash flash.
 * - `scenic`: an ink drop blooms into the disc, the black koi whirls in, Magatsumi cuts the disc and it heals.
 * - `scenicUkiyoE`: the icon is pulled as a woodblock print (keyblock, bokashi sky, mist, Hokusai's great wave, the
 *   vermilion sun), the black koi leaps out of the wave, Magatsumi cuts the wave, a seal is stamped, and the print
 *   dissolves into the living icon.
 */
export type EntranceAnimation = "simple" | "scenic" | "scenicUkiyoE";

export type EntranceOptions = TimelineOptions &
	BreakLoopOptions & {
		entrance: EntranceAnimation;
		/** The drawing in use (the scenic intro lands on its disc and simplifies itself for the glyph). */
		art: EntenArt;
		/** The look: `ukiyoe` keeps the woodblock print (sky, mist, wave, sun ring, seal) on the tile at all times. */
		variant: EntenIconVariant;
	};

/** Seconds the intro occupies on the timeline (0 when skipped). */
export function getEntranceDuration(entrance: EntranceAnimation, intro: boolean): number {
	if (!intro) return 0;
	return { simple: INTRO_DURATION, scenic: SCENIC_DURATION, scenicUkiyoE: UKIYOE_DURATION }[entrance];
}

/** Pose `elapsed` seconds after the animation started: the entrance and the steady spin, then the break loop on top. */
export function getPoseAt(elapsed: number, options: EntranceOptions): Pose {
	const pose = getEntrancePoseAt(elapsed, options);
	// The ukiyo-e look keeps its print layers; the ukiyo-e entrance hands off onto exactly this pose.
	if (options.variant === "ukiyoe") {
		// ...and moves for good: the wave heaves and the clouds drift (the `ukiyoe` look is never still while it animates).
		const print = pose.print ?? VARIANT_PRINT_POSE;
		pose.print = { ...print, loop: getPrintLoop(elapsed, getEntranceDuration(options.entrance, options.intro)) };
	}
	addBreakLoop(pose, elapsed - getEntranceDuration(options.entrance, options.intro), options.art, options);
	return pose;
}

function getEntrancePoseAt(elapsed: number, options: EntranceOptions): Pose {
	if (!options.intro) return getSimplePoseAt(elapsed, options);
	if (options.entrance === "scenic") return getScenicPoseAt(elapsed, options);
	if (options.entrance === "scenicUkiyoE") return getUkiyoePoseAt(elapsed, { ...options, keepPrint: options.variant === "ukiyoe" });
	return getSimplePoseAt(elapsed, options);
}

/** What the tile shows before the intro starts (and so on the very first paint): blank washi, or the finished icon without an intro. */
export function getRestingPose(options: EntranceOptions, shouldAnimate: boolean): Pose {
	const pose = getEntranceRestingPose(options, shouldAnimate);
	// The ukiyo-e look shows its print from the first paint (the ukiyo-e entrance starts from its own blank print instead).
	return options.variant === "ukiyoe" && !pose.print ? { ...pose, print: VARIANT_PRINT_POSE } : pose;
}

function getEntranceRestingPose(options: EntranceOptions, shouldAnimate: boolean): Pose {
	if (!shouldAnimate || !options.intro) return SETTLED_POSE;
	if (options.entrance === "scenic") return getScenicBlankPose(options);
	if (options.entrance === "scenicUkiyoE") return getUkiyoeBlankPose({ ...options, keepPrint: options.variant === "ukiyoe" });
	return BLANK_POSE;
}
