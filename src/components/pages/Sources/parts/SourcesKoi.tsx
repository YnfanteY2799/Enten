import { m, useReducedMotion } from "motion/react";
import { useId, type ReactNode } from "react";

const KOI_BODY = "M0,0 C5,-6 17,-7 27,-2 C30,0 30,0 27,2 C17,7 5,6 0,0 Z";
const KOI_TAIL = "M27,0 C31,-3 35,-7 39,-6 C36,-2 36,2 39,6 C35,7 31,3 27,0 Z";
const SWIM_PATH = "M20,140 C120,40 300,40 380,120 S560,220 640,120 S520,10 360,60 S80,220 20,140 Z";

/** The first koi takes the mode ink; the second is a quiet neutral shadow. */
const SWIMMERS = [
	{ start: 0, scale: 1, fill: "var(--primary)", bodyOpacity: 0.55, tailOpacity: 0.45 },
	{ start: 0.42, scale: 0.82, fill: "currentColor", bodyOpacity: 0.28, tailOpacity: 0.22 },
] as const;

const RIPPLES = [
	{ x: 120, y: 70, r: 26, delay: 0 },
	{ x: 520, y: 170, r: 34, delay: 2.3 },
	{ x: 380, y: 120, r: 18, delay: 4.6 },
] as const;

/**
 * Two koi drifting along one slow loop, with ripples. Pure decoration behind the hero.
 *
 * Trap: it fills its parent, so the parent needs `relative isolate overflow-hidden`. Under reduced motion the koi stand still and the ripples hold at a faint ring.
 * The brush edge is a filter local to this svg, so there is no global `<defs>` to forget.
 *
 * @example
 * ```tsx
 * <section className="relative isolate overflow-hidden">
 *   <SourcesKoi />
 * </section>
 * ```
 */
export default function SourcesKoi(): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const filterId = `koi-ink-${useId().replace(/:/g, "")}`;

	return (
		<svg viewBox="0 0 660 240" className="pointer-events-none absolute inset-0 -z-10 h-full w-full text-foreground" aria-hidden>
			<defs>
				<filter id={filterId} x="-5%" y="-20%" width="110%" height="140%">
					<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" />
					<feDisplacementMap in="SourceGraphic" scale="3" />
				</filter>
			</defs>
			{SWIMMERS.map(({ start, scale, fill, bodyOpacity, tailOpacity }) => (
				<m.g
					key={start}
					initial={{ offsetDistance: `${start * 100}%` }}
					style={{ offsetPath: `path("${SWIM_PATH}")`, offsetRotate: "auto 180deg" }}
					transition={{ duration: 46, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
					animate={reduce ? undefined : { offsetDistance: [`${start * 100}%`, `${start * 100 + 100}%`] }}
				>
					<g transform={`scale(${scale})`} filter={`url(#${filterId})`}>
						<path d={KOI_BODY} fill={fill} opacity={bodyOpacity} />
						<path d={KOI_TAIL} fill={fill} opacity={tailOpacity} />
						{start === 0 && <circle cx="9" cy="-1.5" r="2.4" fill="var(--background)" opacity="0.7" />}
					</g>
				</m.g>
			))}
			{RIPPLES.map(({ x, y, r, delay }) => (
				<m.circle
					cx={x}
					cy={y}
					r={r}
					fill="none"
					strokeWidth="0.8"
					key={`${x}-${y}`}
					stroke="currentColor"
					initial={{ opacity: 0, scale: 0.4 }}
					style={{ transformOrigin: `${x}px ${y}px` }}
					animate={reduce ? { opacity: 0.12 } : { opacity: [0, 0.16, 0], scale: [0.4, 1.4, 1.8] }}
					transition={{ duration: 7, delay, repeat: Number.POSITIVE_INFINITY, ease: "easeOut" }}
				/>
			))}
		</svg>
	);
}
