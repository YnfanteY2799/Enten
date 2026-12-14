import { lerp, mulberry32 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useTransform } from "motion/react";
import { useMemo } from "react";
import { SEASON_TINT, SKY } from "../utils/sky.ts";

import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";
import type { SkyWash } from "../utils/sky.ts";
import type { InkPhase, InkSky as InkSkyState } from "../utils/types.ts";

type InkCelestialProps = { sky: InkSkyState; wash: SkyWash; dark: boolean; clock: MotionValue<number> };

const RAYS = [-22, 24] as const;

/** Sun disc size by phase: low suns look bigger, the way a red dawn does. */
const SUN_DISC: Record<InkPhase, number> = { dawn: 40, day: 28, dusk: 44, night: 28 };

function InkRay({ angle, color, clock }: { angle: number; color: string; clock: MotionValue<number> }): ReactNode {
	// Hooks
	const rotate = useTransform(clock, (t) => angle + 3.2 * Math.sin(t * 0.21 + angle));

	return (
		<m.span
			style={{ rotate, background: `linear-gradient(to bottom, ${color}, transparent)` }}
			className="absolute top-0 left-0 block h-75 w-9 origin-top -translate-x-1/2 opacity-25"
		/>
	);
}

function arc(fraction: number, floor: number, height: number): { left: number; top: number } {
	return { left: 8 + 84 * fraction, top: floor - height * Math.sin(Math.PI * fraction) };
}

/**
 * The sun or the moon, with a breathing glow, on an arc across the card.
 *
 * Why an arc in percent: the card has no fixed size, so the body is placed by `left` and `top` once a minute, and only its glow moves with the clock.
 * The moon's crescent is an inset shadow, so it costs no extra layer. Rays only appear while the sun is up.
 *
 * @example
 * ```tsx
 * <InkCelestial sky={sky} wash={wash} dark clock={clock} />
 * ```
 */
function InkCelestial({ sky, wash, dark, clock }: InkCelestialProps): ReactNode {
	// Hooks
	const breathe = useTransform(clock, (t) => 1 + 0.045 * Math.sin(t * 0.8));

	// Constants
	const isSun = sky.sun !== null;
	const glowSize = isSun ? 260 : 190;
	const fraction = sky.sun ?? sky.moon ?? 0.5;
	const disc = isSun ? SUN_DISC[sky.phase] : 24;
	const glowAlpha = isSun ? (dark ? "66" : "8c") : dark ? "4d" : "40";
	const { left, top } = isSun ? arc(fraction, 72, 58) : arc(fraction, 64, 48);

	return (
		<div className="absolute size-0" style={{ left: `${left}%`, top: `${top}%` }}>
			{isSun && RAYS.map((angle) => <InkRay key={angle} angle={angle} color={`${wash.glow}${dark ? "30" : "4d"}`} clock={clock} />)}
			<m.span
				style={{
					scale: breathe,
					width: glowSize,
					height: glowSize,
					background: `radial-gradient(circle, ${wash.glow}${glowAlpha} 0%, transparent 66%)`,
				}}
				className="absolute top-0 left-0 block -translate-x-1/2 -translate-y-1/2 rounded-full"
			/>
			<span
				style={{
					width: disc,
					height: disc,
					backgroundColor: wash.disc,
					boxShadow: !isSun && dark ? "inset -7px -1px 0 0 #0b1431cc" : undefined,
				}}
				className="absolute top-0 left-0 block -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60"
			/>
		</div>
	);
}

type Star = {
	id: number;
	left: number;
	top: number;
	size: number;
	speed: number;
	phase: number;
};

const STAR_COUNT = 18;

function InkStar({ star, clock, level, color }: { star: Star; clock: MotionValue<number>; level: number; color: string }): ReactNode {
	// Hooks
	const opacity = useTransform(clock, (t) => level * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase))));

	return (
		<m.span
			style={{
				opacity,
				left: `${star.left}%`,
				top: `${star.top}%`,
				width: star.size,
				height: star.size,
				backgroundColor: color,
			}}
			className="absolute block rounded-full"
		/>
	);
}

/**
 * A handful of stars that twinkle on the scene clock. Pass `level` 0 and nothing is drawn.
 *
 * Trap: positions come from a fixed seed, so the sky does not reshuffle when the phase changes.
 *
 * @example
 * ```tsx
 * <InkStars clock={clock} level={wash.stars} color={wash.star} />
 * ```
 */
function InkStars({ clock, level, color }: { clock: MotionValue<number>; level: number; color: string }): ReactNode {
	// Memoized Constants
	const stars = useMemo<Array<Star>>(() => {
		const rng = mulberry32(20_260_612);
		return Array.from({ length: STAR_COUNT }, (_, id) => ({
			id,
			left: lerp(3, 97, rng()),
			top: lerp(4, 58, rng()),
			size: lerp(1.2, 2.6, rng()),
			speed: lerp(0.5, 1.6, rng()),
			phase: lerp(0, Math.PI * 2, rng()),
		}));
	}, []);

	if (level <= 0) return null;

	return (
		<>
			{stars.map((star) => (
				<InkStar key={star.id} star={star} clock={clock} level={level} color={color} />
			))}
		</>
	);
}

const MIST: Record<InkPhase, { color: string; alpha: number }> = {
	dawn: { color: "#ffe2d2", alpha: 1 },
	day: { color: "#ffffff", alpha: 0.45 },
	dusk: { color: "#f6d0e0", alpha: 0.8 },
	night: { color: "#9fb2e8", alpha: 0.35 },
};

const BANDS = [
	{ bottom: "6%", height: 110, speed: 0.11, span: 46, phase: 0 },
	{ bottom: "34%", height: 90, speed: 0.08, span: 62, phase: 2.1 },
] as const;

function MistBand({
	band,
	clock,
	background,
	opacity,
}: {
	band: (typeof BANDS)[number];
	clock: MotionValue<number>;
	background: string;
	opacity: number;
}): ReactNode {
	// Hooks
	const x = useTransform(clock, (t) => band.span * Math.sin(t * band.speed + band.phase));

	return (
		<m.div
			style={{
				x,
				bottom: band.bottom,
				height: band.height,
				background,
				opacity,
			}}
			className="absolute -inset-x-[12%]"
		/>
	);
}

/**
 * Two slow bands of low mist drifting sideways. Strongest at dawn, nearly gone at noon.
 *
 * Why gradients and no blur: a radial gradient is already soft, and it keeps the bands cheap to move.
 *
 * @example
 * ```tsx
 * <InkMist phase="dawn" dark clock={clock} />
 * ```
 */
function InkMist({ phase, dark, clock }: { phase: InkPhase; dark: boolean; clock: MotionValue<number> }): ReactNode {
	// Constants
	const { color, alpha } = MIST[phase];
	const background = `radial-gradient(closest-side, ${color}, transparent)`;
	const opacity = alpha * (dark ? 0.16 : 0.5);

	return (
		<>
			{BANDS.map((band) => (
				<MistBand key={band.bottom} band={band} clock={clock} background={background} opacity={opacity} />
			))}
		</>
	);
}

type InkSkyProps = {
	sky: InkSkyState;
	dark: boolean;
	clock: MotionValue<number>;
	calm: boolean;
};

/**
 * The light of the card: wash, season tint, sun or moon, stars and mist.
 *
 * Why one keyed layer: every part of the sky depends on phase, season and theme. Keying them as one layer means a change crossfades the whole sky
 * over a second and a half instead of snapping, and the old layer leaves on its own.
 * Trap: the layer is the only thing that re-mounts. The clock keeps running underneath, so the koi never hiccup when the sky changes.
 *
 * @example
 * ```tsx
 * <InkSky sky={sky} dark clock={clock} calm={false} />
 * ```
 */
export default function InkSky({ sky, dark, clock, calm }: InkSkyProps): ReactNode {
	// Constants
	const wash = SKY[dark ? "dark" : "light"][sky.phase];
	const tint = SEASON_TINT[dark ? "dark" : "light"][sky.season];
	const layerKey = `${sky.phase}-${sky.season}-${dark ? "d" : "l"}`;

	return (
		<AnimatePresence initial={false}>
			<m.div
				key={layerKey}
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				exit={{ opacity: 0 }}
				transition={{ duration: 1.5, ease: MOTION_EASE_OUT }}
				className="absolute inset-0"
			>
				<div
					className="absolute inset-0"
					style={{
						background: `linear-gradient(168deg, ${wash.top}, ${wash.bottom})`,
					}}
				/>
				<div
					className="absolute inset-0"
					style={{
						background: `radial-gradient(70% 95% at 10% 100%, ${tint}, transparent 72%)`,
					}}
				/>
				<InkCelestial sky={sky} wash={wash} dark={dark} clock={clock} />
				<InkStars clock={clock} level={wash.stars} color={wash.star} />
				{!calm && <InkMist phase={sky.phase} dark={dark} clock={clock} />}
			</m.div>
		</AnimatePresence>
	);
}
