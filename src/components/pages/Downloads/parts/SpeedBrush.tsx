import { m, useReducedMotion } from "motion/react";
import { useId, useMemo, type ReactNode } from "react";

type SpeedBrushProps = {
	/** Last ~60 download samples in bytes/sec (oldest → newest). */
	samples: ReadonlyArray<number>;
};

type Pt = { x: number; y: number };

const W = 320;
const H = 120;
const PAD = 6;

/**
 * Catmull–Rom through the samples → cubic Bézier. Tension 1/6 is the usual centripetal-ish look.
 */
function smoothLinePath(points: ReadonlyArray<Pt>): string {
	if (points.length === 0) return "";
	if (points.length === 1) {
		const only = points[0];
		if (!only) return "";
		return `M ${only.x} ${only.y}`;
	}
	const first = points[0];
	if (!first) return "";
	let d = `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
	for (let i = 0; i < points.length - 1; i++) {
		const p0 = points[i - 1] ?? points[i] ?? first;
		const p1 = points[i] ?? first;
		const p2 = points[i + 1] ?? p1;
		const p3 = points[i + 2] ?? p2;
		const cp1x = p1.x + (p2.x - p0.x) / 6;
		const cp1y = p1.y + (p2.y - p0.y) / 6;
		const cp2x = p2.x - (p3.x - p1.x) / 6;
		const cp2y = p2.y - (p3.y - p1.y) / 6;
		d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
	}
	return d;
}

function areaFromLine(linePath: string, lastX: number): string {
	if (!linePath) return "";
	return `${linePath} L ${lastX.toFixed(2)} ${(H - PAD).toFixed(2)} L ${PAD} ${(H - PAD).toFixed(2)} Z`;
}

/**
 * Sixty-second download speed: smooth brush line, ink bed, and a drifting dither wash.
 *
 * Trap: dither motion freezes under reduced motion; the curve still updates with live samples.
 *
 * @example
 * ```tsx
 * <SpeedBrush samples={history} />
 * ```
 */
export default function SpeedBrush({ samples }: SpeedBrushProps): ReactNode {
	// Hooks
	const uid = useId();
	const reduce = useReducedMotion();
	const ditherA = `${uid}-dither-a`;
	const ditherB = `${uid}-dither-b`;
	const clipId = `${uid}-clip`;
	const glowId = `${uid}-glow`;

	// Memoized Constants
	const geometry = useMemo(() => {
		const values = samples.length > 0 ? samples : [0];
		const rawPeak = Math.max(1, ...values);
		// Hold a little headroom so a spike does not squash the whole minute.
		const peak = rawPeak * 1.08;
		const step = values.length > 1 ? (W - PAD * 2) / (values.length - 1) : 0;
		const points: Array<Pt> = values.map((bps, index) => ({
			x: PAD + index * step,
			y: H - PAD - (Math.max(0, bps) / peak) * (H - PAD * 2),
		}));
		const linePath = smoothLinePath(points);
		const last = points[points.length - 1];
		const lastX = last?.x ?? PAD;
		return { linePath, areaPath: areaFromLine(linePath, lastX), last };
	}, [samples]);

	return (
		<svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-16 w-full min-w-0 sm:h-20" role="img" aria-hidden>
			<defs>
				<filter id={ditherA} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
					<feTurbulence type="fractalNoise" baseFrequency="1.45 1.2" numOctaves="2" seed="3" stitchTiles="stitch" result="noise" />
					<feColorMatrix in="noise" type="saturate" values="0" result="grey" />
					<feComponentTransfer in="grey" result="bits">
						<feFuncR type="discrete" tableValues="0 0 1 1" />
						<feFuncG type="discrete" tableValues="0 0 1 1" />
						<feFuncB type="discrete" tableValues="0 0 1 1" />
					</feComponentTransfer>
					<feColorMatrix in="bits" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="alpha" />
					<feFlood result="ink" style={{ floodColor: "var(--primary)" }} />
					<feComposite in="ink" in2="alpha" operator="in" />
				</filter>
				<filter id={ditherB} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
					<feTurbulence type="fractalNoise" baseFrequency="1.6 1.05" numOctaves="2" seed="19" stitchTiles="stitch" result="noise" />
					<feColorMatrix in="noise" type="saturate" values="0" result="grey" />
					<feComponentTransfer in="grey" result="bits">
						<feFuncR type="discrete" tableValues="0 1 1" />
						<feFuncG type="discrete" tableValues="0 1 1" />
						<feFuncB type="discrete" tableValues="0 1 1" />
					</feComponentTransfer>
					<feColorMatrix in="bits" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="alpha" />
					<feFlood result="ink" style={{ floodColor: "var(--primary)" }} />
					<feComposite in="ink" in2="alpha" operator="in" />
				</filter>
				<clipPath id={clipId} clipPathUnits="userSpaceOnUse">
					<path d={geometry.areaPath} />
				</clipPath>
				<filter id={glowId} x="-20%" y="-40%" width="140%" height="180%" colorInterpolationFilters="sRGB">
					<feGaussianBlur stdDeviation="1.4" result="blur" />
					<feMerge>
						<feMergeNode in="blur" />
						<feMergeNode in="SourceGraphic" />
					</feMerge>
				</filter>
			</defs>

			{/* Soft ink bed */}
			<path d={geometry.areaPath} fill="var(--primary)" fillOpacity="0.08" />

			{/* Dynamic dither: two drifting screens that cross-fade inside the fill */}
			<g clipPath={`url(#${clipId})`}>
				<m.g
					animate={reduce ? false : { x: [0, -16, 0], opacity: [0.5, 0.9, 0.5] }}
					transition={reduce ? { duration: 0 } : { duration: 7.5, repeat: Infinity, ease: "easeInOut" }}
				>
					<rect x={-28} y={0} width={W + 56} height={H} filter={`url(#${ditherA})`} fill="white" />
				</m.g>
				<m.g
					animate={reduce ? false : { x: [0, 20, 0], opacity: [0.3, 0.75, 0.3] }}
					transition={reduce ? { duration: 0 } : { duration: 5.2, repeat: Infinity, ease: "easeInOut", delay: 0.35 }}
				>
					<rect x={-36} y={0} width={W + 72} height={H} filter={`url(#${ditherB})`} fill="white" />
				</m.g>
			</g>

			{/* Smooth brush stroke with a quiet glow + live tip */}
			{geometry.linePath ? (
				<>
					<path
						d={geometry.linePath}
						fill="none"
						stroke="var(--primary)"
						strokeOpacity="0.25"
						strokeWidth="5"
						strokeLinejoin="round"
						strokeLinecap="round"
						vectorEffect="non-scaling-stroke"
					/>
					<path
						d={geometry.linePath}
						fill="none"
						stroke="var(--primary)"
						strokeWidth="2.4"
						strokeLinejoin="round"
						strokeLinecap="round"
						vectorEffect="non-scaling-stroke"
						filter={`url(#${glowId})`}
					/>
					{geometry.last ? (
						<m.circle
							cx={geometry.last.x}
							cy={geometry.last.y}
							r={3}
							fill="var(--primary)"
							initial={false}
							animate={reduce ? { opacity: 0.95 } : { opacity: [0.55, 1, 0.55], scale: [0.92, 1.08, 0.92] }}
							transition={reduce ? { duration: 0 } : { duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
							style={{ transformOrigin: `${geometry.last.x}px ${geometry.last.y}px` }}
						/>
					) : null}
				</>
			) : null}
		</svg>
	);
}
