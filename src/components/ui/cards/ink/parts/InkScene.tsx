import { AnimatePresence, m, useAnimationFrame } from "motion/react";
import { calmBeat } from "@/utils/functions/calmBeat.ts";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import useInkPond from "../utils/useInkPond.ts";
import InkParticles from "./InkParticles.tsx";
import InkWater from "./InkWater.tsx";
import KoiJump from "./KoiJump.tsx";

import type { MotionValue } from "motion/react";
import type { ReactNode, RefObject } from "react";
import type { KoiSpec } from "../utils/koi.ts";
import type { Lure } from "../utils/koiSim.ts";
import type { InkPondBox, InkSceneLevel, InkSky as InkSkyState } from "../utils/types.ts";

type InkSceneProps = {
	sky: InkSkyState;
	dark: boolean;
	level: InkSceneLevel;
	school: ReadonlyArray<KoiSpec>;
	seed: number;
	width: number;
	height: number;
	/** On screen and tab visible. The clock only runs while this is true. */
	active: boolean;
	/** Reduced motion asked for a held pose. */
	reduced: boolean;
	/** The shared scene clock, in seconds. */
	clock: MotionValue<number>;
	/** Milliseconds between jumps. 0 or false turns jumping off. */
	jumpEvery: number | false;
	/** Bump to make a koi jump now. */
	jumpTrigger: number;
	/** The un-clipped layer beside the card. The jumping koi is portalled here so it can leave the card. */
	overlayHost: RefObject<HTMLDivElement | null>;
	/** The cursor over the card, if it is there. */
	lure: RefObject<Lure | null>;
	/** The water: the whole card, or a part of it. */
	pondBox: InkPondBox;
	/** The sky, behind everything. */
	backdrop: ReactNode;
};

/** The pose a still scene holds. Picked by eye: particles spread, ripples at three different ages. */
export const STILL_T = 7.3;

/** A long frame (a stalled tab waking up) is clamped, so the koi never teleport. */
const MAX_STEP_MS = 64;

/**
 * The least time between two steps of the scene while a koi jumps or the cursor is over the card: what somebody watches, or does.
 * Every step bends each koi again and writes its paths, some 35 attributes for each, and the browser lays the drawing out again,
 * so a screen of 120 Hz would pay for the scene twice, and one of 240 Hz four times.
 * Trap: under a frame of 60 Hz (16.7 ms) with room for a frame that comes early, so such a screen never loses a step. 120 Hz and
 * 144 Hz get every second frame.
 */
const MIN_QUICK_STEP_MS = 13;

type InkClockDriverProps = { clock: MotionValue<number>; quick: boolean; lure: RefObject<Lure | null> };

/**
 * Advances the scene clock. Mounted to run the scene, unmounted to stop it, so a paused hero holds no frame callback at all.
 * While the koi only swim it steps on the calm beat, 30 times a second and on the frames of everything else that moves by itself
 * (`calmBeat.ts`). Koi swim slowly.
 */
function InkClockDriver({ clock, quick, lure }: InkClockDriverProps): null {
	// Refs
	const waitedRef = useRef<number>(0);
	const beatRef = useRef<number>(0);

	// Hooks
	useAnimationFrame((_time, delta) => {
		waitedRef.current += delta;
		const beat = calmBeat();
		if (quick || lure.current !== null ? waitedRef.current < MIN_QUICK_STEP_MS : beat === beatRef.current) return;
		beatRef.current = beat;
		clock.set(clock.get() + Math.min(waitedRef.current, MAX_STEP_MS) / 1000);
		waitedRef.current = 0;
	});

	return null;
}

/**
 * Everything behind the hero text: sky, water rings, koi and drifting particles, all moved by one clock.
 *
 * Why one clock: a single `MotionValue` in seconds feeds every layer, so pausing is unmounting `InkClockDriver`,
 * and a held pose (reduced motion, `still`) is a clock nobody advances. The koi sims step on its ticks too.
 * Trap: the clock starts at a seeded offset, so two heroes on one page never show the same frame.
 *
 * @example
 * ```tsx
 * <InkScene sky={sky} dark level="full" school={school} seed={7} width={900} height={260} active reduced={false} clock={clock} jumpEvery={35_000} jumpTrigger={0} overlayHost={overlayRef} lure={lure} pondBox={{ top: 0, height: 260 }} backdrop={<InkSky sky={sky} dark clock={clock} calm={false} />} />
 * ```
 */
export default function InkScene({
	sky,
	dark,
	level,
	school,
	seed,
	width,
	height,
	active,
	reduced,
	clock,
	jumpEvery,
	jumpTrigger,
	overlayHost,
	lure,
	pondBox,
	backdrop,
}: InkSceneProps): ReactNode {
	// Constants
	const held = reduced || level === "still";
	const moving = active && !held;
	const measured = width > 0 && height > 0;
	const { top: pondTop, height: pondHeight, surface = 0 } = pondBox;

	// Hooks
	const pond = useInkPond({
		school,
		seed,
		width,
		height: pondHeight,
		top: pondTop,
		clock,
		moving,
		every: held ? false : jumpEvery,
		trigger: jumpTrigger,
		lure,
	});

	// Constants
	const jumper = pond.jump === null ? undefined : pond.koi[pond.jump.index];
	const overlay = overlayHost.current;

	// Effects
	useEffect(() => {
		if (held) clock.set(STILL_T);
	}, [held, clock]);

	return (
		<>
			<div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
				{backdrop}
				{measured && (
					<div className="absolute inset-x-0" style={{ top: pondTop, height: pondHeight }}>
						<InkWater season={sky.season} seed={seed} width={width} height={pondHeight} dark={dark} clock={clock} koi={pond.koi} />
					</div>
				)}
				<AnimatePresence initial={false}>
					{measured && level !== "calm" && (
						<m.div
							key={`${sky.season}-${sky.phase}-${dark ? "d" : "l"}`}
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
							transition={{ duration: 1.2 }}
							className="absolute inset-0"
						>
							<InkParticles sky={sky} seed={seed} width={width} height={height} dark={dark} clock={clock} />
						</m.div>
					)}
				</AnimatePresence>
				{moving && <InkClockDriver clock={clock} quick={pond.jump !== null} lure={lure} />}
			</div>
			{pond.jump !== null &&
				jumper !== undefined &&
				overlay !== null &&
				createPortal(
					<div className="absolute inset-x-0 bottom-0" style={{ top: pondTop }}>
						<KoiJump jump={pond.jump} koi={jumper} clock={clock} dark={dark} surface={surface} />
					</div>,
					overlay,
				)}
		</>
	);
}
