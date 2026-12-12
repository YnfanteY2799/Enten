import { useAnimationFrame, useInView, useReducedMotion } from "motion/react";
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ClickSim, simulateClicks, type ClickEvent, type ClickStyle } from "./enten-icon-click.ts";
import { getEntranceDuration, getPoseAt, getRestingPose, type EntranceAnimation, type EntranceOptions } from "./enten-icon-entrance.ts";
import { applyPose, createEntenIconValues, type EntenIconValues } from "./enten-icon-values.ts";
import { isClashing } from "./enten-icon-break-loop.ts";
import type { EntenArt } from "./enten-icon-art.ts";
import type { EntenIconVariant } from "./parts/variant-context.ts";

/** Share of the icon that must be on screen before the intro starts. */
const ENTER_AMOUNT = 0.35;

/** Longest step the clock takes in one frame, so a throttled tab resumes smoothly instead of jumping. */
const MAX_FRAME_SECONDS = 0.05;

/** Clicks only count as "after the intro" a moment after it ends. */
const INTRO_CLICK_GRACE = 0.05;

/** Without the spin, the pose stops changing this long after the intro; the loop then idles. */
const SETTLE_AFTER_INTRO = 0.2;

/** Renders the icon at a fixed time (with synthetic clicks) and turns off the internal clock. For tests and frame-exact exports. */
export type EntenIconDebug = { time: number; clicks?: Array<ClickEvent> };

type EntenIconMotionOptions = {
	/** The icon's root element: in-view gating. */
	ref: RefObject<HTMLSpanElement | null>;
	art: EntenArt;
	noAnimation: boolean;
	animateInView: boolean;
	intro: boolean;
	entranceAnimation: EntranceAnimation;
	spin: boolean;
	turnSeconds: number;
	/** The break loop (see `enten-icon-break-loop.ts`); `breakInterval` in seconds. */
	breakLoop: boolean;
	breakInterval: number;
	variant: EntenIconVariant;
	/** Which click plays (see `clickAnimation`). */
	clickStyle: ClickStyle;
	debug?: EntenIconDebug;
};

type EntenIconMotion = {
	values: EntenIconValues;
	sim: ClickSim;
	/** False for reduced motion / `noAnimation`: the icon stays a still picture. */
	shouldAnimate: boolean;
	prefersReducedMotion: boolean;
	/** True once the intro has finished and no clash is running, so a click may play the full effect. */
	canPlayClick: () => boolean;
};

/**
 * Drives every frame of EntenIcon: the intro/spin clock, the click physics, and the in-view gating.
 * Frames are written straight into motion values, so React renders once and never per frame.
 */
export function useEntenIconMotion(options: EntenIconMotionOptions): EntenIconMotion {
	const { ref, art, noAnimation, animateInView, intro, entranceAnimation, spin, turnSeconds, breakLoop, breakInterval, variant, clickStyle, debug } = options;

	// Refs
	const elapsed = useRef(0);
	const isAtRest = useRef(false);

	// Hooks
	const prefersReducedMotion = Boolean(useReducedMotion());
	const hasEntered = useInView(ref, { once: true, amount: ENTER_AMOUNT });
	const isOnScreen = useInView(ref, { amount: 0 });

	// Constants
	const shouldAnimate = !noAnimation && !prefersReducedMotion;
	const isRunning = shouldAnimate && !debug && (!animateInView || hasEntered);
	const introDuration = getEntranceDuration(entranceAnimation, intro);
	const timeline = useMemo<EntranceOptions>(
		() => ({ intro, spin, turnSeconds, entrance: entranceAnimation, art, breakLoop, breakInterval, variant }),
		[intro, spin, turnSeconds, entranceAnimation, art, breakLoop, breakInterval, variant],
	);
	// Before the trigger the tile is blank (so the intro has something to start from); without an intro it is already finished.
	const restingPose = useMemo(() => getRestingPose(timeline, shouldAnimate), [timeline, shouldAnimate]);

	// State (created once). The values start at the resting pose, so the very first paint is already right.
	const [values] = useState(() => {
		const initialValues = createEntenIconValues();
		applyPose(initialValues, art, restingPose);
		return initialValues;
	});
	const [sim] = useState(() => new ClickSim());
	// Clicks already in flight keep the style they started with.
	sim.style = clickStyle;

	/** Clicks play the full effect a moment after the intro, except while a clash runs (then they only squash). */
	function allowsClickEffects(time: number): boolean {
		return time >= introDuration + INTRO_CLICK_GRACE && !isClashing(time - introDuration, timeline);
	}

	function canPlayClick(): boolean {
		return isRunning && allowsClickEffects(elapsed.current);
	}

	function showDebugFrame(): void {
		if (!debug) return;
		const clicks = debug.clicks ?? [];
		const click = clicks.length ? simulateClicks(clicks, debug.time, art.discRadius, allowsClickEffects, !shouldAnimate, clickStyle) : undefined;
		applyPose(values, art, getPoseAt(debug.time, timeline), click);
	}

	function showRestingFrame(): void {
		if (debug || isRunning) return;
		applyPose(values, art, restingPose, sim.getView(art.discRadius));
	}

	function tick(deltaMs: number): void {
		if (debug || !isOnScreen) return;
		if (!isRunning && !sim.isActive) return;

		const dt = Math.min(MAX_FRAME_SECONDS, deltaMs / 1000);
		sim.step(dt);
		const click = sim.getView(art.discRadius);

		if (!isRunning) {
			applyPose(values, art, restingPose, click);
			return;
		}

		elapsed.current += dt;
		// The break loop and the ukiyo-e print's wave and clouds keep the clock running even without the spin.
		const isSettled = !spin && !breakLoop && variant !== "ukiyoe" && elapsed.current > introDuration + SETTLE_AFTER_INTRO && !sim.isActive;
		if (isSettled) {
			if (!isAtRest.current) applyPose(values, art, getPoseAt(elapsed.current, timeline));
			isAtRest.current = true;
			return;
		}
		isAtRest.current = false;
		applyPose(values, art, getPoseAt(elapsed.current, timeline), click);
	}

	// Effects
	useLayoutEffect(showDebugFrame);
	useLayoutEffect(showRestingFrame, [art, debug, isRunning, restingPose, sim, values]);
	useAnimationFrame((_, deltaMs) => tick(deltaMs));

	return { values, sim, shouldAnimate, prefersReducedMotion, canPlayClick };
}
