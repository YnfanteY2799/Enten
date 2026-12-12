import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { KOI_VIEW } from "../utils/koiRig.ts";

import type { MotionValue } from "motion/react";
import type { KoiFrame } from "../utils/koiRig.ts";
import type { KoiSpec } from "../utils/koi.ts";

/** What `KoiBody` reads: the latest frame, and a value that ticks whenever there is a new one. `PondKoi` is one. */
export type KoiRig = { frame: KoiFrame; version: MotionValue<number> };

type KoiBodyProps = {
	spec: KoiSpec;
	rig: KoiRig;
	/** The flat silhouette under the water. */
	shadow?: boolean;
};

const TAIL = "M1,-2.4 C-6,-4 -13,-10 -22,-17 C-27,-13 -26,-7 -24,-3 C-29,-4 -32,-2 -34,0 C-32,2 -29,4 -24,3 C-26,7 -27,13 -22,17 C-13,10 -6,4 1,2.4 Z";
const TAIL_RIBS = "M-3,0 L-24,-14 M-3,0 L-31,0 M-3,0 L-24,14";
/** Right fins are drawn on +y, the left ones mirror them. Order matches `KoiFrame.fins`. */
const FINS = [
	{ side: 1, pelvic: false },
	{ side: -1, pelvic: false },
	{ side: 1, pelvic: true },
	{ side: -1, pelvic: true },
] as const;
/** The skin layers are painted on a box big enough for the tail root at full bend. */
const SKIN = { x: -42, y: -32, width: 98, height: 64 } as const;
const SCALES = "M0,5.4 Q3.5,0.4 7,5.4 M-3.5,2.7 Q0,-2.3 3.5,2.7 M3.5,2.7 Q7,-2.3 10.5,2.7";

function finPath(side: number, pelvic: boolean): string {
	if (pelvic) return `M0,0 C2,${3 * side} 0,${8 * side} -8,${10 * side} C-7,${5 * side} -5,${2 * side} -2,${-0.5 * side} Z`;
	return `M0,0 C3,${4 * side} 0,${12 * side} -12,${16 * side} C-11,${10 * side} -9,${4 * side} -3,${-1 * side} Z`;
}

type FrameNodes = {
	outline: Array<Element>;
	spine: Array<Element>;
	dorsal: Array<Element>;
	tail: Array<Element>;
	head: Array<Element>;
	fins: Array<Element>;
	patches: Array<Element>;
};

/** Looked up once per mount, so a frame is only attribute writes. */
function collectNodes(svg: SVGSVGElement): FrameNodes {
	const all = (selector: string): Array<Element> => [...svg.querySelectorAll(selector)];
	return {
		outline: all("[data-k=outline]"),
		spine: all("[data-k=spine]"),
		dorsal: all("[data-k=dorsal]"),
		tail: all("[data-k=tail]"),
		head: all("[data-k=head]"),
		fins: all("[data-fin]"),
		patches: all("[data-patch]"),
	};
}

function writeFrame(nodes: FrameNodes, frame: KoiFrame): void {
	for (const node of nodes.outline) node.setAttribute("d", frame.outline);
	for (const node of nodes.spine) node.setAttribute("d", frame.spine);
	for (const node of nodes.dorsal) node.setAttribute("d", frame.dorsal);
	for (const node of nodes.tail) node.setAttribute("transform", frame.tail);
	for (const node of nodes.head) node.setAttribute("transform", frame.head);
	for (let i = 0; i < nodes.fins.length; i++) nodes.fins[i]?.setAttribute("transform", frame.fins[i] ?? "");
	for (let i = 0; i < nodes.patches.length; i++) nodes.patches[i]?.setAttribute("d", frame.patches[i] ?? "");
}

/**
 * One koi seen from above, bent along its spine every frame.
 *
 * Why attributes and not React: the body outline, the patches and the fin roots change 60 times a second. `KoiBody` renders once,
 * then copies each new `KoiFrame` straight into `d` and `transform`. The patches and the scale mesh sit inside a clip of the live outline,
 * so they always follow the body.
 * Trap: every joint is an SVG `transform` attribute, never motion's `rotate`/`x`. Motion's CSS transforms on SVG pivot at the viewBox corner in Chrome.
 * Gradient and clip ids come from `useId`, so two koi never share a `url(#...)`.
 *
 * @example
 * ```tsx
 * <KoiBody spec={koi.spec} rig={koi} />
 * ```
 */
export default function KoiBody({ spec, rig, shadow = false }: KoiBodyProps): ReactNode {
	// Refs
	const svgRef = useRef<SVGSVGElement>(null);

	// Hooks
	const uid = useId().replace(/:/g, "");

	// Constants
	const ids = { clip: `${uid}c`, base: `${uid}b`, scales: `${uid}m` };
	const finFill = shadow ? "#000" : spec.fin;
	const baseColours = spec.base.length === 1 ? [spec.base[0], spec.base[0]] : spec.base;
	const baseStops = baseColours.map((colour, index) => ({ colour, offset: index / (baseColours.length - 1) }));
	const view = `${KOI_VIEW.x} ${KOI_VIEW.y} ${KOI_VIEW.w} ${KOI_VIEW.h}`;
	const { frame } = rig;

	// Effects
	useLayoutEffect(() => {
		const svg = svgRef.current;
		if (!svg) return;
		const nodes = collectNodes(svg);
		const write = (): void => writeFrame(nodes, rig.frame);
		write();
		const unsubscribe = rig.version.on("change", write);
		return (): void => unsubscribe();
	}, [rig]);

	return (
		<svg ref={svgRef} viewBox={view} className="size-full overflow-visible" aria-hidden>
			{!shadow && (
				<defs>
					<clipPath id={ids.clip}>
						<path data-k="outline" d={frame.outline} />
					</clipPath>
					<linearGradient id={ids.base} gradientUnits="userSpaceOnUse" x1="0" y1="-13" x2="0" y2="13">
						{baseStops.map((stop) => (
							<stop key={stop.offset} offset={stop.offset} stopColor={stop.colour} />
						))}
					</linearGradient>
					<pattern id={ids.scales} width="7" height="5.4" patternUnits="userSpaceOnUse">
						<path d={SCALES} fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="0.45" />
					</pattern>
				</defs>
			)}
			{FINS.map(({ side, pelvic }, index) => (
				<g key={`${side}${pelvic}`} data-fin transform={frame.fins[index]}>
					<path d={finPath(side, pelvic)} fill={finFill} opacity={spec.finOpacity} />
					{!shadow && !pelvic && (
						<path
							d={`M-1,${side} L-10,${14.5 * side} M-2,${0.5 * side} L-5,${8 * side}`}
							fill="none"
							stroke={spec.stripes ? "#16161a" : "#fff"}
							strokeOpacity={spec.stripes ? 0.55 : 0.28}
							strokeWidth="0.9"
						/>
					)}
				</g>
			))}
			<g data-k="tail" transform={frame.tail}>
				<path d={TAIL} fill={shadow ? "#000" : spec.tail} opacity={spec.tailOpacity} />
				{!shadow && <path d={TAIL_RIBS} fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="0.6" />}
			</g>
			{shadow ? (
				<path data-k="outline" d={frame.outline} fill="#000" />
			) : (
				<>
					<g clipPath={`url(#${ids.clip})`}>
						<rect {...SKIN} fill={`url(#${ids.base})`} />
						{spec.patches.map((patch, index) => (
							<path key={patch.d} data-patch d={frame.patches[index]} fill={patch.fill} />
						))}
						<rect {...SKIN} fill={`url(#${ids.scales})`} opacity={spec.scales} />
						{/* Shade that follows the bend: dark along the edges, a gloss down the back. */}
						<path data-k="outline" d={frame.outline} fill="none" stroke="#000" strokeOpacity="0.26" strokeWidth="6" />
						<path
							data-k="spine"
							d={frame.spine}
							fill="none"
							stroke="#fff"
							strokeOpacity={0.1 + spec.sheen * 0.35}
							strokeWidth="5"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</g>
					<path data-k="outline" d={frame.outline} fill="none" stroke="#fff" strokeOpacity={spec.rim} strokeWidth="0.7" />
					<path data-k="dorsal" d={frame.dorsal} fill={spec.fin} opacity={spec.finOpacity * 0.8} />
					<g data-k="head" transform={frame.head}>
						<path d="M-6,-9.5 Q-8.5,0 -6,9.5" fill="none" stroke="#000" strokeOpacity="0.28" strokeWidth="0.8" />
						<circle cx="3" cy="-6.6" r="1.8" fill="#0d0d12" />
						<circle cx="3" cy="6.6" r="1.8" fill="#0d0d12" />
						<circle cx="3.5" cy="-7.1" r="0.5" fill="#fff" opacity="0.7" />
						<circle cx="3.5" cy="6.1" r="0.5" fill="#fff" opacity="0.7" />
					</g>
				</>
			)}
		</svg>
	);
}
