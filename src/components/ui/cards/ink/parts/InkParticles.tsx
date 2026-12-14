import { lerp, mulberry32 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { m, useTransform } from "motion/react";
import { useMemo } from "react";
import { PARTICLE_COLORS, particlePlan } from "../utils/sky.ts";

import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";
import type { ParticleKind } from "../utils/sky.ts";
import type { InkSky } from "../utils/types.ts";

type ParticleSpec = {
	id: number;
	kind: ParticleKind;
	color: string;
	/** Drawn size in px. */
	size: number;
	x0: number;
	y0: number;
	/** Seconds for one fall, one wander or one twinkle. */
	period: number;
	phase: number;
	phase2: number;
	drift: number;
	sway: number;
	swayCycles: number;
	spin: number;
	opacity: number;
	/** Second wander period, so fireflies never trace the same loop twice. */
	period2: number;
};

type ParticlePose = {
	x: number;
	y: number;
	rotate: number;
	opacity: number;
	scale: number;
};

const PERIOD: Record<ParticleKind, [number, number]> = {
	petal: [15, 24],
	leaf: [13, 20],
	snow: [20, 32],
	firefly: [9, 16],
	glint: [3, 7],
};
const SIZE: Record<ParticleKind, [number, number]> = {
	petal: [10, 15],
	leaf: [13, 19],
	snow: [2, 4.2],
	firefly: [3, 4.5],
	glint: [2, 3.4],
};

/** The particles for one season and hour. Specs are plain numbers; the pose at any moment is a pure function of them. */
function buildParticles(
	kind: ParticleKind,
	count: number,
	colors: ReadonlyArray<string>,
	rng: () => number,
	width: number,
	height: number,
): Array<ParticleSpec> {
	return Array.from({ length: count }, (_, id) => ({
		id,
		kind,
		color: colors[Math.floor(rng() * colors.length)] ?? "#fff",
		size: lerp(SIZE[kind][0], SIZE[kind][1], rng()),
		x0: lerp(0, width, rng()),
		y0: kind === "firefly" ? lerp(height * 0.38, height * 0.95, rng()) : lerp(0, height, rng()),
		period: lerp(PERIOD[kind][0], PERIOD[kind][1], rng()),
		period2: lerp(7, 13, rng()),
		phase: rng(),
		phase2: rng() * Math.PI * 2,
		drift: kind === "snow" ? lerp(-10, 24, rng()) : lerp(30, 110, rng()),
		sway: kind === "snow" ? lerp(5, 12, rng()) : lerp(12, 26, rng()),
		swayCycles: lerp(1.6, 3.4, rng()),
		spin: lerp(0.4, 1.4, rng()) * (rng() > 0.5 ? 1 : -1),
		opacity: kind === "snow" ? lerp(0.45, 0.85, rng()) : kind === "glint" ? lerp(0.5, 0.9, rng()) : lerp(0.55, 0.9, rng()),
	}));
}

function wrap(value: number): number {
	return value - Math.floor(value);
}

/** Opacity ramp so a falling particle appears and leaves without popping at the edges. */
function edge(u: number): number {
	return Math.min(1, u / 0.08, (1 - u) / 0.12);
}

const TAU = Math.PI * 2;

function particlePose(spec: ParticleSpec, t: number, height: number): ParticlePose {
	if (spec.kind === "firefly") {
		const blink = 0.5 + 0.5 * Math.sin((TAU * t) / (spec.period * 0.55) + spec.phase2);
		return {
			x: spec.x0 + 38 * Math.sin((TAU * t) / spec.period + spec.phase2) + 14 * Math.sin((TAU * t) / spec.period2),
			y: spec.y0 + 20 * Math.sin((TAU * t) / spec.period2 + spec.phase * TAU),
			rotate: 0,
			opacity: spec.opacity * blink ** 2.2,
			scale: 0.7 + 0.5 * blink,
		};
	}

	if (spec.kind === "glint") {
		const spark = Math.max(0, Math.sin(TAU * (t / spec.period + spec.phase))) ** 6;
		return {
			x: spec.x0,
			y: spec.y0,
			rotate: 45,
			opacity: spec.opacity * spark,
			scale: 0.5 + spark,
		};
	}

	const u = wrap(t / spec.period + spec.phase);
	const swing = Math.sin(TAU * (spec.swayCycles * u) + spec.phase2);
	const flutter = spec.kind === "leaf" ? 38 * swing + spec.spin * 90 * u : spec.kind === "petal" ? spec.spin * 360 * u + 18 * swing : 0;
	return {
		x: spec.x0 + spec.drift * u + spec.sway * swing,
		y: -24 + u * (height + 48),
		rotate: flutter,
		opacity: spec.opacity * edge(u),
		scale: 1,
	};
}

type InkParticleProps = {
	spec: ParticleSpec;
	height: number;
	clock: MotionValue<number>;
};

function ParticleShape({ spec }: { spec: ParticleSpec }): ReactNode {
	if (spec.kind === "petal") {
		return (
			<svg viewBox="0 0 14 14" width={spec.size} height={spec.size} aria-hidden>
				<path d="M7 13.2 C2.2 9.6 2 3.6 5.4 1.2 L7 3.2 L8.6 1.2 C12 3.6 11.8 9.6 7 13.2Z" fill={spec.color} />
			</svg>
		);
	}
	if (spec.kind === "leaf") {
		return (
			<svg viewBox="0 0 14 15" width={spec.size} height={spec.size} aria-hidden>
				<path d="M7 13.5 L7 8.2 C1.5 8.4 -0.2 3.6 2 1 C3.8 2.8 5.8 2.4 7 4.2 C8.2 2.4 10.2 2.8 12 1 C14.2 3.6 12.5 8.4 7 8.2Z" fill={spec.color} />
				<path d="M7 14.5 L7 7" stroke="#000" strokeOpacity="0.25" strokeWidth="0.8" />
			</svg>
		);
	}
	if (spec.kind === "glint") {
		return (
			<svg viewBox="0 0 10 10" width={spec.size * 3} height={spec.size * 3} aria-hidden>
				<path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4Z" fill={spec.color} />
			</svg>
		);
	}
	const glow = spec.kind === "firefly" ? `0 0 ${spec.size * 3.5}px ${spec.size * 0.9}px ${spec.color}88` : undefined;
	return (
		<span
			className="block rounded-full"
			style={{
				width: spec.size,
				height: spec.size,
				backgroundColor: spec.color,
				boxShadow: glow,
			}}
		/>
	);
}

/**
 * One particle (petal, leaf, snowflake, firefly or glint) placed by the clock.
 *
 * Why one pose object and four derived values: `particlePose` is computed once per frame, and each style channel only reads a field of it.
 *
 * @example
 * ```tsx
 * <InkParticle spec={spec} height={260} clock={clock} />
 * ```
 */
function InkParticle({ spec, height, clock }: InkParticleProps): ReactNode {
	// Hooks
	const pose = useTransform(clock, (t) => particlePose(spec, t, height));
	const x = useTransform(pose, (p) => p.x);
	const y = useTransform(pose, (p) => p.y);
	const rotate = useTransform(pose, (p) => p.rotate);
	const opacity = useTransform(pose, (p) => p.opacity);
	const scale = useTransform(pose, (p) => p.scale);

	return (
		<m.span style={{ x, y, rotate, opacity, scale }} className="absolute top-0 left-0 block">
			<ParticleShape spec={spec} />
		</m.span>
	);
}

type InkParticlesProps = {
	sky: InkSky;
	seed: number;
	width: number;
	height: number;
	dark: boolean;
	clock: MotionValue<number>;
};

/**
 * The season's drifting things: sakura in spring, fireflies on summer evenings, ginkgo leaves in autumn, snow in winter.
 *
 * Why so few: every particle is a moving layer. Nine to twenty is enough to read as weather and stays cheap on a laptop.
 * Trap: the specs depend on the hero size, so a resize re-rolls them. That is rare and invisible compared to stretching old positions.
 *
 * @example
 * ```tsx
 * <InkParticles sky={sky} seed={7} width={900} height={260} dark clock={clock} />
 * ```
 */
export default function InkParticles({ sky, seed, width, height, dark, clock }: InkParticlesProps): ReactNode {
	// Memoized Constants
	const specs = useMemo(() => {
		const { kind, count } = particlePlan(sky.season, sky.phase);
		return buildParticles(kind, count, PARTICLE_COLORS[dark ? "dark" : "light"][kind], mulberry32(seed ^ 0x2545f491), width, height);
	}, [sky.season, sky.phase, seed, width, height, dark]);

	return (
		<>
			{specs.map((spec) => (
				<InkParticle key={`${spec.kind}-${spec.id}`} spec={spec} height={height} clock={clock} />
			))}
		</>
	);
}
