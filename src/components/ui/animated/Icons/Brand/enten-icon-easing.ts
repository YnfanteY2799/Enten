import { clamp01, FULL_TURN } from "./enten-icon-motion.ts";

/** Curves shared by the scenic intros. Pure functions of time. */

export type Span = { from: number; to: number };

/** Ease-out that swings past 1 and settles back onto exactly 1 at `x = 1`. */
export function easeOutBack(x: number, overshoot: number): number {
	const t = clamp01(x) - 1;
	return 1 + (overshoot + 1) * t ** 3 + overshoot * t ** 2;
}

/** 0 → 1 across `span`, clamped. */
export function progress(elapsed: number, span: Span): number {
	return clamp01((elapsed - span.from) / (span.to - span.from));
}

/** A damped oscillation that starts at 1 and rings out: the shape every "kick and settle" uses. */
export function ring(age: number, decay: number, period: number): number {
	return age < 0 ? 0 : Math.exp(-age / decay) * Math.cos((2 * Math.PI * age) / period);
}

export type DecayingSpin = {
	/** The surplus spin runs over this span; at `span.to` the speed is exactly the steady speed. */
	span: Span;
	/** Extra degrees turned on top of the steady spin while it runs (with the spin off, the full extra turn ends at rest). */
	extraDegrees: number;
	/** Surplus speed fades as `(1 − u)^exponent`. */
	fadeExponent: number;
};

/**
 * Koi angle (degrees): over `span` the speed is `steady + surplus·(1 − u)^k`, so it starts fast, slows down and reaches the
 * steady speed exactly at `span.to`, with the angle continuing at that speed afterwards (no ease-in needed).
 */
export function getDecayingSpinAngle(elapsed: number, steadySpeed: number, { span, extraDegrees, fadeExponent }: DecayingSpin): number {
	const duration = span.to - span.from;
	const power = fadeExponent + 1;
	const surplusSpeed = (extraDegrees * power) / duration;

	const u = clamp01((elapsed - span.from) / duration);
	const angleAt = (share: number): number => steadySpeed * duration * share + ((surplusSpeed * duration) / power) * (1 - (1 - share) ** power);
	const angle = angleAt(u) + steadySpeed * Math.max(0, elapsed - span.to);
	return angle % FULL_TURN;
}
