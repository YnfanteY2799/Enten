import { useId, useMemo, type ReactNode } from "react";
import { m, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/utils/consts/ease.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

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

type SplashEnsoProps = {
	mode: Mode;
	size?: number;
};

/**
 * Hero ensō drawn in one continuous brush stroke, followed by the mode-inked 点.
 *
 * @example
 * ```tsx
 * <SplashEnso mode="anime" size={132} />
 * ```
 */
export default function SplashEnso({ mode, size = 132 }: SplashEnsoProps): ReactNode {
	// Hooks
	const uid = useId().replace(/:/g, "");
	const reduce = Boolean(useReducedMotion());

	// Memoized Constants
	const d = useMemo((): string => ensoPath(50, 50, 35, 14), []);
	const mid = useMemo((): string => ensoCenterline(50, 50, 35), []);

	// Constants
	const maskId = `splash-enso-${uid}`;
	const angle = mode === "anime" ? 0 : 180;

	return (
		<svg viewBox="0 0 100 100" width={size} height={size} className="overflow-visible text-foreground" aria-hidden>
			<defs>
				<mask id={maskId} maskUnits="userSpaceOnUse">
					{reduce ? (
						<rect width="100" height="100" fill="#fff" />
					) : (
						<m.path
							d={mid}
							fill="none"
							stroke="#fff"
							strokeWidth={28}
							strokeLinecap="round"
							strokeLinejoin="round"
							initial={{ pathLength: 0 }}
							animate={{ pathLength: 1 }}
							transition={{ duration: 1.15, ease: EASE_OUT, delay: 0.15 }}
						/>
					)}
				</mask>
			</defs>
			<path d={d} fill="currentColor" mask={`url(#${maskId})`} />
			<g transform={`rotate(${angle} 50 50)`}>
				<m.circle
					r="8.5"
					cx="50"
					cy="15"
					fill="var(--primary)"
					style={{ transformOrigin: "50px 15px" }}
					initial={reduce ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.45 }}
					animate={{ opacity: 1, scale: 1 }}
					transition={reduce ? { duration: 0 } : { duration: 0.42, ease: EASE_OUT, delay: 1.05 }}
				/>
			</g>
		</svg>
	);
}
