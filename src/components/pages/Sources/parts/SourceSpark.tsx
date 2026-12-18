import { animate, m, useMotionValue, useReducedMotion, type MotionValue } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, type ReactNode } from "react";

import type { SourceTone, SparkBar } from "../utils/index.ts";

/** While a check is in flight, a soft crest travels across the bars. */
type SourceSparkProps = {
	bars: ReadonlyArray<SparkBar>;
	tone: SourceTone;
	checking?: boolean;
	/** Show on small screens too (sheet status card). */
	alwaysShow?: boolean;
};
type SparkBarPartProps = {
	bar: SparkBar;
	index: number;
	count: number;
	wave: boolean;
	tone: SourceTone;
	phase: MotionValue<number>;
	/** Sheet card: flex bars that span the status card width. */
	sheet?: boolean;
};
const BAR_TONE: Record<SourceTone, string> = { ok: "bg-emerald-500/80", slow: "bg-amber-500/80", failing: "bg-red-500/70", off: "bg-foreground/25" };

const WAVE_SEC = 1.65;

/** Soft Gaussian bump around the traveling crest (phase 0→1). */
function crestLift(phase: number, index: number, count: number): number {
	const pos = count <= 1 ? 0 : index / (count - 1);
	// Slightly faster than one width so the crest never parks on an edge.
	const crest = (phase * 1.2) % 1;
	let d = Math.abs(pos - crest);
	if (d > 0.5) d = 1 - d;
	return Math.exp(-d * d * 52);
}

function SparkBarPart({ bar, tone, index, count, wave, phase, sheet = false }: SparkBarPartProps): ReactNode {
	// Constants
	const settled = Math.max(bar.height, 0.04);
	const fail = bar.height < 0.12;
	const ink = fail ? "bg-red-500/45" : BAR_TONE[tone];

	// Hooks
	const scaleY = useMotionValue<number>(settled);
	const opacity = useMotionValue<number>(1);

	// Effects
	useEffect(() => {
		if (!wave) {
			const grow = animate(scaleY, settled, { type: "spring", stiffness: 360, damping: 30, mass: 0.75 });
			const fade = animate(opacity, 1, { duration: 0.22, ease: [0.22, 1, 0.36, 1] });
			return (): void => {
				grow.stop();
				fade.stop();
			};
		}

		function paint(p: number): void {
			const lift = crestLift(p, index, count);
			const peak = Math.min(1, settled + (1 - settled) * 0.78);
			const floor = Math.max(0.07, settled * 0.72);
			scaleY.set(floor + (peak - floor) * lift);
			opacity.set(0.42 + 0.58 * lift);
		}

		paint(phase.get());
		const unsubscribe = phase.on("change", paint);
		return (): void => {
			unsubscribe();
		};
	}, [wave, settled, phase, index, count, scaleY, opacity]);

	return (
		<m.span
			className={cn("origin-bottom", sheet ? "min-w-0 flex-1 rounded-t-[3px] rounded-b-px" : "w-0.75 rounded-[1px]", ink)}
			style={{ height: "100%", scaleY, opacity }}
		/>
	);
}

/**
 * 24-bar health spark from `sources_health` (`aria-hidden`; the status sentence carries meaning).
 * Height 0 = no answer → red. While checking, one crest sweeps the row; it springs back when the result lands.
 */
export default function SourceSpark({ bars, tone, checking = false, alwaysShow = false }: SourceSparkProps): ReactNode {
	// Hooks
	const reduceMotion = useReducedMotion() === true;
	const phase = useMotionValue<number>(0);

	// Constants
	const wave = checking && !reduceMotion;
	const count = bars.length;

	// Effects
	useEffect(() => {
		if (!wave) {
			phase.set(0);
			return;
		}

		const controls = animate(phase, 1, { duration: WAVE_SEC, ease: "linear", repeat: Infinity });

		return (): void => {
			controls.stop();
		};
	}, [wave, phase]);

	return (
		<div
			aria-hidden
			className={cn(
				"flex items-end",
				alwaysShow ? "h-10 w-full gap-1.5" : "h-8 w-auto shrink-0 gap-px max-md:hidden",
			)}
		>
			{bars.map((bar, i) => (
				<SparkBarPart key={bar.id} bar={bar} tone={tone} index={i} count={count} wave={wave} phase={phase} sheet={alwaysShow} />
			))}
		</div>
	);
}
