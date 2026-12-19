import { useId, useMemo, type ReactNode } from "react";
import { m, useReducedMotion } from "motion/react";
import { DURATION, EASE_IN_OUT, EASE_OUT_STRONG } from "../utils/motion.ts";
import { useEntrance } from "../utils/entrance.ts";

import type { Mode } from "../utils/utils.ts";

function ensoPath(cx: number, cy: number, r: number, w: number, seed = 3): string {
	const start = -0.62 * Math.PI;
	const sweep = 1.84 * Math.PI;
	const n = 160;
	const outer: Array<[number, number]> = [];
	const inner: Array<[number, number]> = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const a = start + sweep * t;
		const press = Math.min(1, (t / 0.05) ** 0.6);
		const swell = 0.72 + 0.5 * Math.sin(Math.PI * Math.min(1, t / 0.8)) ** 0.8;
		const lift = t > 0.66 ? 1 - ((t - 0.66) / 0.34) ** 1.35 * 0.9 : 1;
		const wobble = 1 + 0.06 * Math.sin(t * 23 + seed) + 0.04 * Math.sin(t * 9.1 + seed * 2);
		const ww = w * press * swell * lift * wobble;
		const rr = r * (1 + 0.03 * Math.sin(t * 4.2 + seed) - 0.02 * t);
		outer.push([cx + Math.cos(a) * (rr + ww * 0.58), cy + Math.sin(a) * (rr + ww * 0.58)]);
		inner.push([cx + Math.cos(a) * (rr - ww * 0.42), cy + Math.sin(a) * (rr - ww * 0.42)]);
	}
	const pts = [...outer, ...inner.reverse()];
	return `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join("L")}Z`;
}

function ensoCenterline(cx: number, cy: number, r: number, seed = 3): string {
	const start = -0.62 * Math.PI;
	const sweep = 1.84 * Math.PI;
	const n = 80;
	const parts: Array<string> = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const a = start + sweep * t;
		const rr = r * (1 + 0.03 * Math.sin(t * 4.2 + seed) - 0.02 * t);
		const cmd = i === 0 ? "M" : "L";
		parts.push(`${cmd}${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
	}
	return parts.join("");
}

type Props = { size?: number; mode?: Mode; className?: string };

/**
 * The Enten mark. On first entrance the brush stroke is drawn; the 点 then settles.
 *
 * Trap: the draw mask is skipped under reduced motion and after the entrance
 * has finished, so later mode spins do not retrace the stroke.
 *
 * @example
 * ```tsx
 * <Enso size={30} mode={mode} />
 * ```
 */
export default function Enso({ size = 30, mode = "anime", className }: Props): ReactNode {
	// Hooks
	const entrance = useEntrance();
	const uid = useId().replace(/:/g, "");
	const reducePref = Boolean(useReducedMotion());

	// Memoized Constants
	const d = useMemo((): string => ensoPath(50, 50, 35, 14), []);
	const mid = useMemo((): string => ensoCenterline(50, 50, 35), []);

	// Constants
	const maskId = `enso-draw-${uid}`;
	const angle = mode === "anime" ? 0 : 180;
	const reduce = reducePref || entrance.reduce;
	const draw = entrance.enabled && !entrance.done && !reduce;
	const visible = !entrance.enabled || entrance.done || entrance.inView;

	return (
		<svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
			<defs>
				<mask id={maskId} maskUnits="userSpaceOnUse">
					{draw ? (
						<m.path
							d={mid}
							fill="none"
							stroke="#fff"
							strokeWidth={28}
							strokeLinecap="round"
							strokeLinejoin="round"
							initial={{ pathLength: 0 }}
							animate={{ pathLength: visible ? 1 : 0 }}
							transition={{ duration: entrance.timing.enso.duration, ease: EASE_OUT_STRONG, delay: entrance.timing.enso.delay }}
						/>
					) : (
						<rect width="100" height="100" fill="#fff" />
					)}
				</mask>
			</defs>
			<path d={d} fill="currentColor" mask={`url(#${maskId})`} />
			<m.g
				initial={false}
				animate={{ rotate: angle }}
				style={{ transformOrigin: "50px 50px" }}
				transition={reduce ? { duration: 0 } : { duration: DURATION.morph, ease: EASE_IN_OUT }}
			>
				<m.circle
					r="9"
					cx="50"
					cy="15"
					fill="var(--primary)"
					style={{ transformOrigin: "50px 15px" }}
					animate={{ opacity: visible ? 1 : 0, scale: 1 }}
					initial={draw ? { opacity: 0, scale: 0.7 } : false}
					transition={{
						ease: EASE_OUT_STRONG,
						delay: reduce ? 0 : entrance.timing.enso.delay + 0.28,
						duration: reduce ? entrance.timing.reduceDuration : 0.28,
					}}
				/>
			</m.g>
		</svg>
	);
}
