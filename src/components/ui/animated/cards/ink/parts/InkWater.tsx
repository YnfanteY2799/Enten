import { lerp, mulberry32 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { m, useTransform } from "motion/react";
import { useMemo } from "react";
import { KOI_VIEW } from "../utils/koiRig.ts";
import { RIPPLE_PLAN } from "../utils/sky.ts";
import KoiBody from "./KoiBody.tsx";

import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";
import type { InkSeason } from "../utils/types.ts";
import type { PondKoi } from "../utils/useInkPond.ts";

type Ripple = {
	id: string;
	x: number;
	y: number;
	w: number;
	period: number;
	phase: number;
};

type InkRipplesProps = {
	season: InkSeason;
	seed: number;
	width: number;
	height: number;
	dark: boolean;
	clock: MotionValue<number>;
};

const ASPECT = 0.42;

/** Each ripple is two rings, the second one trailing, so a drop reads as water and not as a growing circle. */
const RING_LAG = [0, 0.16] as const;

function RippleRing({ ripple, lag, peak, clock }: { ripple: Ripple; lag: number; peak: number; clock: MotionValue<number> }): ReactNode {
	// Constants
	const h = ripple.w * ASPECT;

	// Hooks
	const life = useTransform(clock, (t) => {
		const raw = t / ripple.period + ripple.phase - lag;
		return raw - Math.floor(raw);
	});
	const scale = useTransform(life, (u) => 0.12 + 0.88 * (1 - (1 - u) ** 2.2));
	const opacity = useTransform(life, (u) => peak * (1 - u) ** 1.5 * Math.min(1, u * 9));

	return (
		<m.div
			style={{
				x: ripple.x - ripple.w / 2,
				y: ripple.y - h / 2,
				width: ripple.w,
				height: h,
				scale,
				opacity,
			}}
			className="absolute top-0 left-0 text-foreground"
		>
			<svg viewBox="0 0 100 42" className="size-full overflow-visible" aria-hidden>
				<ellipse cx="50" cy="21" rx="49" ry="20" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
			</svg>
		</m.div>
	);
}

/**
 * Slow water rings on the pond. More of them and faster in summer, almost still in winter.
 *
 * Why seeded by the season: the same hero keeps its ripple spots while the hour changes, and a new season rolls new ones.
 * Trap: `vectorEffect="non-scaling-stroke"` keeps the line one pixel wide while the ellipse is scaled by the clock.
 *
 * @example
 * ```tsx
 * <InkRipples season="summer" seed={7} width={900} height={260} dark clock={clock} />
 * ```
 */
function InkRipples({ season, seed, width, height, dark, clock }: InkRipplesProps): ReactNode {
	// Memoized Constants
	const ripples = useMemo<Array<Ripple>>(() => {
		const plan = RIPPLE_PLAN[season];
		const rng = mulberry32(seed ^ 0x51ed270b);
		return Array.from({ length: plan.count }, (_, index) => ({
			id: `${season}-${index}`,
			x: lerp(width * 0.08, width * 0.92, rng()),
			y: lerp(height * 0.3, height * 0.92, rng()),
			w: lerp(90, 170, rng()),
			period: plan.period * lerp(0.85, 1.2, rng()),
			phase: rng(),
		}));
	}, [season, seed, width, height]);

	// Constants
	const peak = dark ? 0.22 : 0.26;

	return <>{ripples.map((ripple) => RING_LAG.map((lag) => <RippleRing key={`${ripple.id}-${lag}`} ripple={ripple} lag={lag} peak={peak} clock={clock} />))}</>;
}

/**
 * One koi and the soft shadow it throws on the pond floor, both placed by the pose the pond writes.
 * Trap: the shadow is a flat black copy with a small static blur. Only its transform moves, so the blur is not re-rasterised per frame by React.
 */
function InkKoi({ koi, dark }: { koi: PondKoi; dark: boolean }): ReactNode {
	// Constants
	const { pose, sim, spec } = koi;
	const width = KOI_VIEW.w * sim.scale;
	const height = KOI_VIEW.h * sim.scale;

	// Dependant Hooks
	const inCard = useTransform(() => pose.opacity.get() * (1 - pose.overlay.get()));
	const shadow = useTransform(() => pose.shadow.get() * (1 - pose.overlay.get()) * (dark ? 0.16 : 0.25));

	return (
		<>
			<m.div
				style={{ width, height, x: pose.shadowX, y: pose.shadowY, rotate: pose.rotate, scale: pose.scale, opacity: shadow }}
				className="absolute top-0 left-0 blur-[1.5px]"
			>
				<KoiBody spec={spec} rig={koi} shadow />
			</m.div>
			<m.div style={{ width, height, x: pose.x, y: pose.y, rotate: pose.rotate, scale: pose.scale, opacity: inCard }} className="absolute top-0 left-0">
				<KoiBody spec={spec} rig={koi} />
			</m.div>
		</>
	);
}

type InkWaterProps = { season: InkSeason; seed: number; width: number; height: number; dark: boolean; clock: MotionValue<number>; koi: ReadonlyArray<PondKoi> };

/**
 * The water: rings spreading on the surface and the koi under it.
 *
 * Why together: both live under the particles and above the sky, and both are sized by the card.
 *
 * @example
 * ```tsx
 * <InkWater season="summer" seed={7} width={900} height={260} dark clock={clock} koi={pond.koi} />
 * ```
 */
export default function InkWater({ season, seed, width, height, dark, clock, koi }: InkWaterProps): ReactNode {
	return (
		<>
			<InkRipples season={season} seed={seed} width={width} height={height} dark={dark} clock={clock} />
			{koi.map((one) => (
				<InkKoi key={one.spec.id} koi={one} dark={dark} />
			))}
		</>
	);
}
