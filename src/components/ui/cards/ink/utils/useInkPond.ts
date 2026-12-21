import { mulberry32 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { type MotionValue, motionValue } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { startJump, stepKoi } from "./koiJump.ts";
import { buildKoiFrame, KOI_VIEW, parsePath, toDeg } from "./koiRig.ts";
import { createKoiSim } from "./koiSim.ts";

import type { SplashEvent } from "./koiJump.ts";
import type { KoiFrame, ParsedPath } from "./koiRig.ts";
import type { KoiSim, Lure, Pond } from "./koiSim.ts";
import type { KoiSpec } from "./koi.ts";

/** Where the drawing of one koi goes on a frame. All motion values, so React never re-renders to move a fish. */
export type KoiPose = {
	x: MotionValue<number>;
	y: MotionValue<number>;
	rotate: MotionValue<number>;
	scale: MotionValue<number>;
	opacity: MotionValue<number>;
	shadowX: MotionValue<number>;
	shadowY: MotionValue<number>;
	/** 0 to 1, times the theme's shadow strength. */
	shadow: MotionValue<number>;
	/** 1 while the koi jumps: the overlay copy shows and the in-card copy hides. A hard swap, so there is never a double fish. */
	overlay: MotionValue<number>;
};

/** One koi of the pond: its looks, its sim, and the frame the drawing reads. `version` ticks once per new frame. */
export type PondKoi = { spec: KoiSpec; sim: KoiSim; patches: Array<ParsedPath>; frame: KoiFrame; version: MotionValue<number>; pose: KoiPose };

/** The jump the overlay is showing, and the splashes it has thrown so far. */
export type JumpView = { index: number; splashes: Array<SplashEvent> };

type PondState = ReturnType<typeof createPond>;

/** A jump belongs to the pond it started in. A resized or re-seeded pond drops it without an effect. */
type JumpState = JumpView & { pond: PondState };

type InkPondInput = {
	school: ReadonlyArray<KoiSpec>;
	seed: number;
	width: number;
	height: number;
	/** How far the pond starts below the card's top. The cursor arrives in card pixels. */
	top: number;
	clock: MotionValue<number>;
	/** On screen, tab visible, motion allowed. Jumps only start while this is true. */
	moving: boolean;
	/** Milliseconds between jumps. `0` or `false` turns jumping off. */
	every: number | false;
	trigger: number;
	/** The cursor over the card, if it is there. The koi come to look at it. */
	lure: RefObject<Lure | null>;
};

/** Seconds of swimming simulated before the first paint, so a held or reduced-motion scene shows a koi mid-stride, not a stiff start pose. */
const WARM_UP = 8;
/** How long the overlay stays after re-entry, for the splash to finish. */
const SPLASH_TAIL = 1.4;

function writePose(koi: PondKoi): void {
	const { sim, pose } = koi;
	const w = KOI_VIEW.w * sim.scale;
	const h = KOI_VIEW.h * sim.scale;
	const jumping = sim.jump !== null && sim.jump.phase !== "approach";
	// How far out of the water, 0 to 1: the koi looks closer to us and its shadow on the pond floor fades.
	const air = jumping ? Math.min(1, Math.max(0, (sim.length * 0.5 - sim.y) / sim.length)) : 0;
	const gap = (5 + 9 * sim.depth) * sim.scale;
	pose.x.set(sim.x - w / 2);
	pose.y.set(sim.y - h / 2);
	pose.rotate.set(toDeg(sim.heading));
	pose.scale.set(1 - 0.06 * sim.depth + 0.1 * air);
	pose.opacity.set(0.96 - 0.22 * sim.depth);
	pose.shadowX.set(sim.x - w / 2 + gap * 0.6);
	pose.shadowY.set(sim.y - h / 2 + gap);
	pose.shadow.set((1 - 0.35 * sim.depth) * (1 - air));
	pose.overlay.set(jumping ? 1 : 0);
	koi.frame = buildKoiFrame(sim, koi.patches);
	koi.version.set(koi.version.get() + 1);
}

function createPond(school: ReadonlyArray<KoiSpec>, seed: number, w: number, h: number): { pond: Pond; koi: Array<PondKoi> } {
	const pond: Pond = { w, h, rng: mulberry32(seed ^ 0x7f4a7c15), lure: null };
	const koi = school.map((spec, index): PondKoi => {
		const sim = createKoiSim(pond, index);
		const patches = spec.patches.map((patch) => parsePath(patch.d));
		const value = (): MotionValue<number> => motionValue(0);
		const pose: KoiPose = {
			x: value(),
			y: value(),
			rotate: value(),
			scale: value(),
			opacity: value(),
			shadowX: value(),
			shadowY: value(),
			shadow: value(),
			overlay: value(),
		};
		return { spec, sim, patches, frame: buildKoiFrame(sim, patches), version: value(), pose };
	});
	const sims = koi.map((k) => k.sim);
	for (let t = 0; t < WARM_UP; t += 1 / 30)
		for (const sim of sims)
			stepKoi(
				sim,
				1 / 30,
				pond,
				sims.filter((other) => other !== sim),
				0,
				() => {},
			);
	for (const k of koi) writePose(k);
	return { pond, koi };
}

/**
 * The live pond: a sim per koi stepped on every tick of the scene clock, and the jump schedule.
 *
 * Why a sim and not a formula of time: a koi that bursts, glides, turns off walls and leaves a jump with real momentum
 * has to remember where it was. The clock still owns time, so pausing the clock pauses the pond, and a held clock holds the warm-up pose.
 * Trap: a jump re-renders twice (start and end) plus once per splash. Everything else writes motion values only.
 *
 * @example
 * ```ts
 * const { koi, jump } = useInkPond({ school, seed, width, height, top: 0, clock, moving, every: 35_000, trigger, lure });
 * ```
 */
export default function useInkPond({ school, seed, width, height, top, clock, moving, every, trigger, lure }: InkPondInput): {
	koi: Array<PondKoi>;
	jump: JumpView | null;
} {
	// Refs
	const lastTick = useRef<number | null>(null);
	const tickedPond = useRef<PondState | null>(null);
	const nextJumpAt = useRef<number | null>(null);
	const wantJump = useRef<boolean>(false);
	const splashUntil = useRef<number>(0);

	// State
	const [jumpState, setJump] = useState<JumpState | null>(null);

	// Memoized Constants
	const pond = useMemo(() => createPond(school, seed, width, height), [school, seed, width, height]);

	// Constants
	const interval = every === false || every <= 0 ? null : every / 1000;
	const jump = jumpState !== null && jumpState.pond === pond ? jumpState : null;

	// Dependant Hooks
	const tick = useEffectEvent((t: number): void => {
		// A new pond starts its own timeline.
		const last = tickedPond.current === pond ? lastTick.current : null;
		tickedPond.current = pond;
		lastTick.current = t;
		const dt = last === null ? 0 : t - last;
		// A held clock jumps straight to its pose, and a reset pond starts over: neither is a step to simulate.
		if (dt <= 0 || dt > 0.25 || width === 0) return;
		const { koi } = pond;
		pond.pond.lure = lure.current === null ? null : { x: lure.current.x, y: lure.current.y - top };
		const sims = koi.map((k) => k.sim);
		const jumping = koi.findIndex((k) => k.sim.jump !== null);
		if (interval !== null && nextJumpAt.current === null) nextJumpAt.current = t + interval;
		const due = wantJump.current || (interval !== null && nextJumpAt.current !== null && t >= nextJumpAt.current);
		if (due && moving && jump === null && jumping === -1 && koi.length > 0) {
			wantJump.current = false;
			const index = Math.floor(pond.pond.rng() * koi.length);
			const chosen = koi[index];
			if (chosen !== undefined) {
				startJump(chosen.sim, pond.pond);
				setJump({ index, splashes: [], pond });
			}
		}
		const fresh: Array<SplashEvent> = [];
		for (const k of koi) {
			stepKoi(
				k.sim,
				dt,
				pond.pond,
				sims.filter((other) => other !== k.sim),
				t,
				(splash) => fresh.push(splash),
			);
			writePose(k);
		}
		if (fresh.length > 0) {
			splashUntil.current = t + SPLASH_TAIL;
			setJump((view) => (view === null ? view : { ...view, splashes: [...view.splashes, ...fresh] }));
		}
		if (jump !== null && koi[jump.index]?.sim.jump === null && t > splashUntil.current) {
			setJump(null);
			nextJumpAt.current = interval === null ? null : t + interval;
		}
	});
	const requestJump = useEffectEvent((): void => {
		if (moving) wantJump.current = true;
	});

	// Effects
	useEffect(() => {
		const unsubscribe = clock.on("change", tick);
		return (): void => unsubscribe();
	}, [clock]);

	useEffect(() => {
		if (trigger !== 0) requestJump();
	}, [trigger]);

	return { koi: pond.koi, jump };
}
