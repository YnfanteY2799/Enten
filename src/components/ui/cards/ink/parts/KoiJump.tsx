import { mulberry32 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { m, useTransform } from "motion/react";
import { type ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import { KOI_VIEW } from "../utils/koiRig.ts";
import KoiBody from "./KoiBody.tsx";

import type { MotionValue } from "motion/react";
import type { SplashEvent } from "../utils/koiJump.ts";
import type { JumpView, PondKoi } from "../utils/useInkPond.ts";

type KoiJumpProps = {
	jump: JumpView;
	koi: PondKoi;
	clock: MotionValue<number>;
	dark: boolean;
	/** Where the water is drawn, in pixels under the pond's top. */
	surface: number;
};

type Drop = { vx: number; vy: number; size: number; delay: number };

/**
 * Droplets for one splash. On the way out they are thrown along the koi's path; on the way back in a wider crown goes up and to both sides.
 * Seeded from the splash time, so the same jump always throws the same drops.
 */
function makeDrops(splash: SplashEvent): Array<Drop> {
	const rng = mulberry32(Math.floor(splash.at * 1000) ^ 0x2c1b3c6d);
	const entry = splash.kind === "entry";
	const speed = Math.hypot(splash.vx, splash.vy);
	const heading = Math.atan2(splash.vy, splash.vx);
	const k = splash.size / 150;
	return Array.from({ length: entry ? 16 : 10 }, () => {
		const angle = entry ? -Math.PI / 2 + (rng() - 0.5) * 2.2 : heading + (rng() - 0.5) * 0.8;
		const v = speed * (entry ? 0.3 + rng() * 0.4 : 0.4 + rng() * 0.45);
		return { vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, size: (3 + rng() * (entry ? 7 : 5)) * Math.max(0.7, k), delay: rng() * 0.06 };
	});
}

/** A drop is ballistic under the jump's own gravity and fades once it falls back to the waterline. */
function SplashDrop({ drop, age, g, color }: { drop: Drop; age: MotionValue<number>; g: number; color: string }): ReactNode {
	// Hooks
	const x = useTransform(age, (a) => drop.vx * Math.max(0, a - drop.delay));
	const y = useTransform(age, (a) => {
		const u = Math.max(0, a - drop.delay);
		return drop.vy * u + 0.5 * g * u * u;
	});
	const opacity = useTransform(age, (a) => {
		const u = a - drop.delay;
		const fallen = drop.vy * u + 0.5 * g * u * u > 6;
		return u < 0 || u > 1.4 || fallen ? 0 : 0.95 * (1 - u / 1.6);
	});

	return (
		<m.span style={{ x, y, opacity, width: drop.size, height: drop.size, backgroundColor: color }} className="absolute -top-0.5 -left-0.5 block rounded-full" />
	);
}

/** A ring spreading on the water from the splash. */
function SplashRing({ age, delay, width, life, color }: { age: MotionValue<number>; delay: number; width: number; life: number; color: string }): ReactNode {
	// Hooks
	const scale = useTransform(age, (a) => 0.12 + 0.88 * Math.sqrt(Math.min(1, Math.max(0, (a - delay) / life))));
	const opacity = useTransform(age, (a) => {
		const u = (a - delay) / life;
		return u < 0 || u > 1 ? 0 : 0.75 * (1 - u);
	});

	return (
		<m.span
			style={{ scale, opacity, width, height: width * 0.32, left: -width / 2, top: (-width * 0.32) / 2, borderColor: color }}
			className="absolute block rounded-[50%] border-2"
		/>
	);
}

function InkSplash({ splash, clock, color }: { splash: SplashEvent; clock: MotionValue<number>; color: string }): ReactNode {
	// Hooks
	const age = useTransform(clock, (t) => t - splash.at);

	// Memoized Constants
	const drops = useMemo(() => makeDrops(splash), [splash]);

	// Constants
	const entry = splash.kind === "entry";
	const rings = entry ? [0, 0.12, 0.26] : [0];

	return (
		<div className="absolute top-0 left-0" style={{ transform: `translateX(${splash.x}px)` }}>
			{rings.map((delay, index) => (
				<SplashRing key={delay} age={age} delay={delay} width={splash.size * (entry ? 1.3 - index * 0.3 : 0.8)} life={entry ? 1.2 : 0.9} color={color} />
			))}
			{drops.map((drop) => (
				<SplashDrop key={`${drop.vx}:${drop.vy}`} drop={drop} age={age} g={splash.g} color={color} />
			))}
		</div>
	);
}

/**
 * The jumping koi and its splashes, in the overlay beside the card, the one layer that is not clipped at the top.
 *
 * Why a copy of the koi: the card clips its scene, so the jumper is drawn a second time up here from the same sim and frame.
 * `pose.overlay` swaps the two copies in one frame when the run-up starts and again after re-entry, so there is never a double fish.
 * Trap: this layer sits above the hero text for about two seconds. It ignores the pointer, and `data-phase` names the jump phase for tests.
 *
 * @example
 * ```tsx
 * {jump && createPortal(<KoiJump jump={jump} koi={pond.koi[jump.index]} clock={clock} dark surface={0} />, overlay)}
 * ```
 */
export default function KoiJump({ jump, koi, clock, dark, surface }: KoiJumpProps): ReactNode {
	// Refs
	const layerRef = useRef<HTMLDivElement>(null);

	// Constants
	const { pose, sim } = koi;
	// Ink blue on dark, deep sumi on light, so the splash reads against the page behind the card and the water in it.
	const color = dark ? "#e6edff" : "#2b3a5c";

	// Effects
	useLayoutEffect(() => {
		const write = (): void => {
			layerRef.current?.setAttribute("data-phase", sim.jump?.phase ?? "after");
		};
		write();
		const unsubscribe = koi.version.on("change", write);
		return (): void => unsubscribe();
	}, [koi, sim]);

	return (
		<div ref={layerRef} className="absolute inset-0">
			<m.div
				style={{
					width: KOI_VIEW.w * sim.scale,
					height: KOI_VIEW.h * sim.scale,
					x: pose.x,
					y: pose.y,
					rotate: pose.rotate,
					scale: pose.scale,
					opacity: pose.overlay,
				}}
				className="absolute top-0 left-0"
			>
				<KoiBody spec={koi.spec} rig={koi} />
			</m.div>
			<div className="absolute inset-x-0" style={{ top: surface }}>
				{jump.splashes.map((splash) => (
					<InkSplash key={`${splash.kind}-${splash.at}`} splash={splash} clock={clock} color={color} />
				))}
			</div>
		</div>
	);
}
