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

/** Right fins are drawn on +y, the left ones mirror them. Order matches `KoiFrame.fins`. */
const FINS = [
	{ side: 1, pelvic: false },
	{ side: -1, pelvic: false },
	{ side: 1, pelvic: true },
	{ side: -1, pelvic: true },
] as const;
/** The skin layers are painted on a box big enough for the tail root at full bend. */
const SKIN = { x: -42, y: -32, width: 98, height: 64 } as const;
/** Stroke width and opacity of each shade layer. Stacked inside the clip they fall off smoothly from the flank, so the body looks round without a blur. */
const SHADE: ReadonlyArray<[number, number]> = [
	[12, 0.03],
	[9, 0.035],
	[6.4, 0.045],
	[4, 0.055],
	[2, 0.08],
];

/** The same for the light along the back, as a share of the variety's sheen. */
const GLOSS: ReadonlyArray<[number, number]> = [
	[9, 0.07],
	[6, 0.08],
	[3.4, 0.1],
	[1.4, 0.12],
];

/** Dark varieties carry a stronger rim. From here up the head is drawn with light lines. */
const DARK_RIM = 0.2;

/** A rounded paddle swept back from its root. */
function finPath(side: number, pelvic: boolean): string {
	const y = (v: number): string => `${v * side}`;
	if (pelvic)
		return `M1,${y(-1)} C1,${y(3)} -2,${y(7.6)} -6.5,${y(9.6)} C-9.5,${y(10.6)} -11.6,${y(8.6)} -11,${y(6)} C-10,${y(2.6)} -6,${y(0)} -3.5,${y(-1.5)} Z`;
	return `M1.5,${y(-1.5)} C2.6,${y(5)} -0.6,${y(13)} -6.4,${y(17.4)} C-10.4,${y(20.2)} -16,${y(19)} -17,${y(14.6)} C-17.6,${y(9.6)} -11,${y(3)} -5,${y(-1.5)} Z`;
}

/** Fin rays, fanned from the root to just short of the edge. */
function finRays(side: number, pelvic: boolean): string {
	const tips: ReadonlyArray<[number, number]> = pelvic
		? [
				[-5.4, 8.6],
				[-8.4, 8.8],
				[-10, 6.4],
			]
		: [
				[-4.6, 15.6],
				[-7.8, 17.2],
				[-11, 17.6],
				[-14, 16.6],
				[-15.6, 13.6],
				[-14.6, 10],
			];
	return tips.map(([x, y]) => `M-1,${0.4 * side} Q${x * 0.36},${y * 0.6 * side} ${x},${y * side}`).join(" ");
}

/** The frame strings that are written to `d` as they are. A node claims one with `data-k`. */
const PATH_KEYS = ["outline", "scales", "gloss", "dorsal", "dorsalBase", "tail", "tailRays"] as const;

type FrameNodes = {
	paths: Array<[Element, (typeof PATH_KEYS)[number]]>;
	head: Array<Element>;
	fins: Array<Element>;
	patches: Array<Element>;
};

/** Looked up once per mount, so a frame is only attribute writes. */
function collectNodes(svg: SVGSVGElement): FrameNodes {
	const all = (selector: string): Array<Element> => [...svg.querySelectorAll(selector)];
	return {
		paths: PATH_KEYS.flatMap((key) => all(`[data-k=${key}]`).map((node): [Element, typeof key] => [node, key])),
		head: all("[data-k=head]"),
		fins: all("[data-fin]"),
		patches: all("[data-patch]"),
	};
}

function writeFrame(nodes: FrameNodes, frame: KoiFrame): void {
	for (const [node, key] of nodes.paths) node.setAttribute("d", frame[key]);
	for (const node of nodes.head) node.setAttribute("transform", frame.head);
	for (let i = 0; i < nodes.fins.length; i++) nodes.fins[i]?.setAttribute("transform", frame.fins[i] ?? "");
	for (let i = 0; i < nodes.patches.length; i++) nodes.patches[i]?.setAttribute("d", frame.patches[i] ?? "");
}

/** Everything fixed to the skull: gill covers, nostrils and eyes. It moves as one piece because a koi's head does not bend. */
function KoiHead({ transform, dark }: { transform: string; dark: boolean }): ReactNode {
	// Constants
	const line = dark ? "#fff" : "#1a1216";

	return (
		<g data-k="head" transform={transform}>
			{[-1, 1].map((side) => (
				<g key={side}>
					<path
						d={`M-3.6,${3.4 * side} C-6.6,${5 * side} -8,${7.6 * side} -7.4,${10.4 * side}`}
						fill="none"
						stroke={line}
						strokeOpacity={dark ? 0.2 : 0.3}
						strokeWidth="0.7"
						strokeLinecap="round"
					/>
					<ellipse cx="9.4" cy={2.5 * side} rx="0.75" ry="0.45" fill={line} opacity="0.45" />
					<g transform={`translate(4.8 ${7.7 * side}) rotate(${-19 * side})`}>
						<ellipse cy={-0.2 * side} rx="2.2" ry="1.2" fill="#1a1216" opacity="0.22" />
						<ellipse cy={0.15 * side} rx="1.45" ry="0.85" fill="#8f7340" />
						<ellipse cy={0.25 * side} rx="1.2" ry="0.72" fill="#0b0a0e" />
						<circle cx="0.4" cy={-0.1 * side} r="0.22" fill="#fff" opacity="0.7" />
					</g>
				</g>
			))}
		</g>
	);
}

/**
 * One koi seen from above, bent along its spine every frame.
 *
 * Why attributes and not React: the body outline, the patches and the fin roots change 60 times a second. `KoiBody` renders once,
 * then copies each new `KoiFrame` straight into `d` and `transform`. The patches and the scales sit inside a clip of the live outline,
 * so they always follow the body.
 * The outline path lives once in `defs` and every layer that needs it is a `<use>`, so a frame writes it once.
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
	const ids = { clip: `${uid}c`, outline: `${uid}o`, fin: `${uid}f`, tail: `${uid}t` };
	const outline = `#${ids.outline}`;
	const [back, flank = back] = spec.base;
	const finRoot = spec.finRoot ?? spec.fin;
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
			<defs>
				<path id={ids.outline} data-k="outline" d={frame.outline} />
				<clipPath id={ids.clip}>
					<use href={outline} />
				</clipPath>
				{/* Fins are dense at the root and almost clear at the edge. */}
				<radialGradient id={ids.fin} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="20">
					<stop offset="0.12" stopColor={finRoot} />
					<stop offset="0.45" stopColor={spec.fin} stopOpacity="0.9" />
					<stop offset="1" stopColor={spec.fin} stopOpacity="0.42" />
				</radialGradient>
				<linearGradient id={ids.tail} gradientUnits="userSpaceOnUse" x1="-34" y1="0" x2="-72" y2="0">
					<stop offset="0" stopColor={spec.tailRoot ?? flank} stopOpacity="0" />
					<stop offset="0.24" stopColor={spec.tailRoot ?? flank} />
					<stop offset="0.6" stopColor={spec.tail} stopOpacity="0.88" />
					<stop offset="1" stopColor={spec.tail} stopOpacity="0.5" />
				</linearGradient>
			</defs>
			{FINS.map(({ side, pelvic }, index) => (
				<g key={`${side}${pelvic}`} data-fin transform={frame.fins[index]} opacity={spec.finOpacity}>
					<path
						d={finPath(side, pelvic)}
						fill={shadow ? "#000" : `url(#${ids.fin})`}
						stroke={shadow ? undefined : spec.ray}
						strokeOpacity="0.22"
						strokeWidth="0.4"
					/>
					{!shadow && (
						<path
							d={finRays(side, pelvic)}
							fill="none"
							stroke={spec.stripes ? "#16161a" : spec.ray}
							strokeOpacity={spec.stripes && !pelvic ? 0.5 : 0.28}
							strokeWidth={spec.stripes && !pelvic ? 0.6 : 0.4}
							strokeLinecap="round"
						/>
					)}
				</g>
			))}
			{shadow ? (
				<use href={outline} fill="#000" />
			) : (
				<>
					<g data-k="head" transform={frame.head} fill="none" stroke={flank} strokeWidth="0.55" strokeOpacity="0.75" strokeLinecap="round">
						<path d="M10,-5.4 Q11.6,-8 8,-9.6 M10,5.4 Q11.6,8 8,9.6 M12,-3.4 Q14.4,-5 12.8,-6.8 M12,3.4 Q14.4,5 12.8,6.8" />
					</g>
					<g clipPath={`url(#${ids.clip})`}>
						<rect {...SKIN} fill={back} />
						<use href={outline} fill="none" stroke={flank} strokeOpacity="0.45" strokeWidth="13" />
						<use href={outline} fill="none" stroke={flank} strokeOpacity="0.6" strokeWidth="7" />
						{/* The faint stroke of its own colour softens the edge, like pigment under the skin. */}
						{spec.patches.map((patch, index) => (
							<path key={patch.d} data-patch d={frame.patches[index]} fill={patch.fill} stroke={patch.fill} strokeOpacity="0.35" strokeWidth="1.3" />
						))}
						<path data-k="scales" d={frame.scales} fill="none" stroke={spec.scaleInk ?? "#1a1216"} strokeOpacity={spec.scales} strokeWidth="0.45" />
						{SHADE.map(([width, opacity]) => (
							<use key={width} href={outline} fill="none" stroke="#24141a" strokeOpacity={opacity} strokeWidth={width} />
						))}
						{/* Soft body light down the back, brightest along the spine. */}
						{GLOSS.map(([width, opacity]) => (
							<path
								key={width}
								data-k="gloss"
								d={frame.gloss}
								fill="#fff"
								fillOpacity={spec.sheen * 0.12}
								stroke="#fff"
								strokeOpacity={spec.sheen * opacity}
								strokeWidth={width}
								strokeLinejoin="round"
							/>
						))}
					</g>
					<use href={outline} fill="none" stroke="#fff" strokeOpacity={spec.rim} strokeWidth="0.5" />
					<path data-k="dorsalBase" d={frame.dorsalBase} fill="none" stroke="#140d1c" strokeOpacity="0.22" strokeWidth="1.6" strokeLinecap="round" />
					<path
						data-k="dorsal"
						d={frame.dorsal}
						fill={spec.fin}
						fillOpacity="0.8"
						stroke={spec.ray}
						strokeOpacity="0.3"
						strokeWidth="0.35"
						opacity={spec.finOpacity}
					/>
					<KoiHead transform={frame.head} dark={spec.rim >= DARK_RIM} />
				</>
			)}
			{/* Over the body: the fin fades in across the tail root, so there is no seam. */}
			<g opacity={spec.tailOpacity}>
				<path
					data-k="tail"
					d={frame.tail}
					fill={shadow ? "#000" : `url(#${ids.tail})`}
					stroke={shadow ? undefined : spec.ray}
					strokeOpacity="0.2"
					strokeWidth="0.4"
				/>
				{!shadow && <path data-k="tailRays" d={frame.tailRays} fill="none" stroke={spec.ray} strokeOpacity="0.28" strokeWidth="0.4" strokeLinecap="round" />}
			</g>
		</svg>
	);
}
