import { AnimatePresence, m, useAnimationFrame } from "motion/react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import useInkPond from "../utils/useInkPond.ts";
import InkParticles from "./InkParticles.tsx";
import InkSky from "./InkSky.tsx";
import InkWater from "./InkWater.tsx";
import KoiJump from "./KoiJump.tsx";

import type { MotionValue } from "motion/react";
import type { ReactNode, RefObject } from "react";
import type { KoiSpec } from "../utils/koi.ts";
import type { Lure } from "../utils/koiSim.ts";
import type { InkSceneLevel, InkSky as InkSkyState } from "../utils/types.ts";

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
};

/** The pose a still scene holds. Picked by eye: particles spread, ripples at three different ages. */
export const STILL_T = 7.3;

/** A long frame (a stalled tab waking up) is clamped, so the koi never teleport. */
const MAX_STEP_MS = 64;

/** Advances the scene clock. Mounted to run the scene, unmounted to stop it, so a paused hero holds no frame callback at all. */
function InkClockDriver({ clock }: { clock: MotionValue<number> }): null {
	useAnimationFrame((_time, delta) => clock.set(clock.get() + Math.min(delta, MAX_STEP_MS) / 1000));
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
 * <InkScene sky={sky} dark level="full" school={school} seed={7} width={900} height={260} active reduced={false} clock={clock} jumpEvery={35_000} jumpTrigger={0} overlayHost={overlayRef} lure={lure} />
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
}: InkSceneProps): ReactNode {
	// Constants
	const held = reduced || level === "still";
	const moving = active && !held;
	const measured = width > 0 && height > 0;

	// Hooks
	const pond = useInkPond({ school, seed, width, height, clock, moving, every: held ? false : jumpEvery, trigger: jumpTrigger, lure });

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
				<InkSky sky={sky} dark={dark} clock={clock} calm={level !== "full"} />
				{measured && <InkWater season={sky.season} seed={seed} width={width} height={height} dark={dark} clock={clock} koi={pond.koi} />}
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
				{moving && <InkClockDriver clock={clock} />}
			</div>
			{pond.jump !== null &&
				jumper !== undefined &&
				overlay !== null &&
				createPortal(<KoiJump jump={pond.jump} koi={jumper} clock={clock} dark={dark} />, overlay)}
		</>
	);
}
