import { m, useAnimationControls, useInView, useReducedMotion, type TargetAndTransition, type Variants } from "motion/react";
import { useCallback, useEffect, useId, useRef, type KeyboardEvent, type MouseEvent } from "react";

export type InViewType = "drawn" | "complex";

export type CalendarIconClickEvent = MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>;

export interface CalendarIconProps {
	/** Rendered width and height in px. */
	size?: number;
	className?: string;
	/**
	 * First-view animation, played once when the icon enters the viewport.
	 * "drawn": the outline draws itself stroke by stroke, then volume fades in.
	 * "complex": a choreographed build (body rises, header drops, rings pop, dots appear).
	 */
	inViewType?: InViewType;
	/** Colour of the header edge, header line and day-dot strokes. */
	strokeColor?: string;
	/** Colour of the body outline below the header (kept softer so the gray body reads as in the reference). */
	bodyStrokeColor?: string;
	/** Called on click and on Enter / Space. The icon always plays its own click animation. */
	onClick?: (event: CalendarIconClickEvent) => void;
	/** Only a picture: no button role, tab stop, label or click. Use it inside a button or a link that already has those. */
	decorative?: boolean;
	/** Change this number (1, 2, 3…) to play the click animation from outside, for example when the host is hovered. */
	plays?: number;
}

/* -------------------------------------------------------------------------- */
/* Source geometry (24x24 stroke icon, stroke-width 1.5, round caps and joins) */
/* -------------------------------------------------------------------------- */

const BODY_D =
	"M13 4H11C7.22876 4 5.34315 4 4.17157 5.17157C3 6.34315 3 8.22876 3 12V14C3 17.7712 3 19.6569 4.17157 20.8284C5.34315 22 7.22876 22 11 22H13C16.7712 22 18.6569 22 19.8284 20.8284C21 19.6569 21 17.7712 21 14V12C21 8.22876 21 6.34315 19.8284 5.17157C18.6569 4 16.7712 4 13 4Z";
const HEADER_LINE_D = "M3 10H21";
const RING_L_D = "M8 2V6";
const RING_R_D = "M16 2V6";

interface DotSource {
	/** Exact path from the source, in reading order (row 1 left to right, then row 2). */
	d: string;
	cx: number;
	cy: number;
}

const DOTS: readonly DotSource[] = [
	{
		d: "M7.25 13.875V14M7.5 14C7.5 14.1381 7.38807 14.25 7.25 14.25C7.11193 14.25 7 14.1381 7 14C7 13.8619 7.11193 13.75 7.25 13.75C7.38807 13.75 7.5 13.8619 7.5 14Z",
		cx: 7.25,
		cy: 14,
	},
	{
		d: "M12 13.875V14M12.25 14C12.25 14.1381 12.1381 14.25 12 14.25C11.8619 14.25 11.75 14.1381 11.75 14C11.75 13.8619 11.8619 13.75 12 13.75C12.1381 13.75 12.25 13.8619 12.25 14Z",
		cx: 12,
		cy: 14,
	},
	{
		d: "M16.75 13.875V14M17 14C17 14.1381 16.8881 14.25 16.75 14.25C16.6119 14.25 16.5 14.1381 16.5 14C16.5 13.8619 16.6119 13.75 16.75 13.75C16.8881 13.75 17 13.8619 17 14Z",
		cx: 16.75,
		cy: 14,
	},
	{
		d: "M7.25 17.875V18M7.5 18C7.5 18.1381 7.38807 18.25 7.25 18.25C7.11193 18.25 7 18.1381 7 18C7 17.8619 7.11193 17.75 7.25 17.75C7.38807 17.75 7.5 17.8619 7.5 18Z",
		cx: 7.25,
		cy: 18,
	},
	{
		d: "M12 17.875V18M12.25 18C12.25 18.1381 12.1381 18.25 12 18.25C11.8619 18.25 11.75 18.1381 11.75 18C11.75 17.8619 11.8619 17.75 12 17.75C12.1381 17.75 12.25 17.8619 12.25 18Z",
		cx: 12,
		cy: 18,
	},
];

/** The dot that lights up warm on click ("today"): x12 y14. */
const TODAY = 1;

const STROKE_W = 1.5;
/** Same viewBox on the icon and on the page-turn overlay so they overlap exactly. */
const VIEW_BOX = "0 0.45 24.4 24.4";
/** Hinge of the page turn: the top edge of the header (y = 4) as a percentage of the viewBox height. */
const PAGE_ORIGIN = `50% ${(((4 - 0.45) / 24.4) * 100).toFixed(3)}%`;
/** Extrusion depth, pushed down and very slightly right (same as the house). */
const DEPTH = 1.3;
const LAYERS = Array.from({ length: 10 }, (_, i) => ((i + 1) / 10) * DEPTH);

/* -------------------------------------------------------------------------- */
/* Variants                                                                   */
/* -------------------------------------------------------------------------- */

type StaticPart =
	| "tilt"
	| "shadow"
	| "all"
	| "body"
	| "header"
	| "page"
	| "pageShade"
	| "ring0"
	| "ring1"
	| "fill"
	| "hShadow"
	| "ringFill"
	| "dotFill"
	| "today"
	| "todayGlow"
	| "sBody"
	| "sHeader"
	| "sRing0"
	| "sRing1";
type Part = StaticPart | `dot${number}` | `glint${number}` | `sDot${number}`;

const POP = { type: "spring", stiffness: 420, damping: 15 } as const;
const BOUNCE = { type: "spring", stiffness: 360, damping: 9 } as const;
/** When the soft fills / extrusion / shadow fade in during the "drawn" entrance. */
const T_FILL = 2.95;
/** Click timeline (seconds): flip runs first, then the dots ripple. */
const T_RIPPLE = 0.45;
const RIPPLE_STEP = 0.09;

const snap = (rest: TargetAndTransition): TargetAndTransition => ({
	...rest,
	transition: { duration: 0 },
});

/** Outline stroke that draws itself in "drawn" and is simply there in "complex". */
const stroke = (delay: number, duration: number): Variants => ({
	hidden: { pathLength: 0, opacity: 0 },
	rest: { pathLength: 1, opacity: 1 },
	complex: snap({ pathLength: 1, opacity: 1 }),
	drawn: {
		pathLength: 1,
		opacity: 1,
		transition: {
			pathLength: { delay, duration, ease: "easeInOut" },
			opacity: { delay, duration: 0.01 },
		},
	},
});

const grow = (delay: number): Variants => ({
	hidden: { opacity: 0, scaleY: 0 },
	rest: { opacity: 1, scaleY: 1 },
	complex: {
		opacity: 1,
		scaleY: 1,
		transition: { delay, duration: 0.55, ease: [0.2, 0.8, 0.2, 1] },
	},
	drawn: snap({ opacity: 1, scaleY: 1 }),
});

const ring = (index: number): Variants => ({
	hidden: { opacity: 0, y: -5, rotate: 0 },
	rest: { opacity: 1, y: 0, rotate: 0 },
	complex: {
		opacity: 1,
		y: 0,
		rotate: 0,
		transition: {
			opacity: { delay: 1.0 + index * 0.12, duration: 0.12 },
			y: { ...BOUNCE, delay: 1.0 + index * 0.12 },
		},
	},
	drawn: snap({ opacity: 1, y: 0, rotate: 0 }),
	click: {
		rotate: [0, index === 0 ? -14 : 12, index === 0 ? 9 : -8, index === 0 ? -4 : 3, 0],
		y: [0, -0.6, 0.2, 0],
		transition: { delay: 0.08 + index * 0.05, duration: 0.7, ease: "easeInOut" },
	},
});

const dotIn = (i: number): number => 1.55 + i * 0.13;

const dotVariants = (i: number): Variants => ({
	hidden: { opacity: 0, scale: 0.2 },
	rest: { opacity: 1, scale: 1 },
	complex: { opacity: 1, scale: 1, transition: { ...POP, delay: dotIn(i) } },
	drawn: snap({ opacity: 1, scale: 1 }),
	click: {
		scale: [1, 1.55, 0.92, 1],
		transition: { delay: T_RIPPLE + i * RIPPLE_STEP, duration: 0.45, times: [0, 0.35, 0.7, 1] },
	},
	clickReduced: { scale: 1 },
});

const glintVariants = (i: number): Variants => ({
	hidden: { opacity: 0, scale: 0.5 },
	rest: { opacity: 0, scale: 0.5 },
	complex: {
		opacity: [0, 0.95, 0],
		scale: [0.5, 1.5, 1.9],
		transition: { delay: dotIn(i) + 0.08, duration: 0.5, times: [0, 0.3, 1], ease: "easeOut" },
	},
	drawn: snap({ opacity: 0, scale: 0.5 }),
});

const VARIANTS: Record<string, Variants> = {
	tilt: {
		hidden: {},
		rest: {},
		complex: {},
		drawn: {},
		click: {
			rotateX: [0, -14, 6, 0],
			rotateY: [0, -22, 10, 0],
			transition: { duration: 1.0, times: [0, 0.3, 0.65, 1], ease: "easeInOut" },
		},
	},
	shadow: {
		hidden: { opacity: 0, scaleX: 0.4 },
		rest: { opacity: 1, scaleX: 1 },
		complex: { opacity: 1, scaleX: 1, transition: { duration: 0.6, ease: "easeOut" } },
		drawn: { opacity: 1, scaleX: 1, transition: { delay: T_FILL, duration: 0.8, ease: "easeOut" } },
		click: {
			scaleX: [1, 0.88, 1.05, 1],
			transition: { duration: 0.6, times: [0, 0.25, 0.6, 1] },
		},
	},
	all: {
		hidden: {},
		rest: {},
		complex: {},
		drawn: {},
		click: {
			scaleX: [1, 1.06, 0.97, 1.02, 1],
			scaleY: [1, 0.9, 1.06, 0.99, 1],
			transition: { duration: 0.65, times: [0, 0.2, 0.5, 0.75, 1], ease: "easeInOut" },
		},
	},
	body: grow(0.15),
	header: {
		rest: { opacity: 1, y: 0, scaleY: 1 },
		hidden: { opacity: 1, y: -26, scaleY: 1 },
		complex: {
			y: 0,
			opacity: 1,
			scaleY: [1, 0.88, 1.04, 1],
			transition: {
				opacity: { duration: 0 },
				y: { type: "spring", stiffness: 260, damping: 13, delay: 0.62 },
				scaleY: { delay: 0.82, duration: 0.4, times: [0, 0.3, 0.65, 1] },
			},
		},
		drawn: snap({ opacity: 1, y: 0, scaleY: 1 }),
	},
	/** The sheet that flips up and over the rings on click; invisible otherwise. */
	page: {
		rest: { opacity: 0, rotateX: 0 },
		hidden: { opacity: 0, rotateX: 0 },
		drawn: snap({ opacity: 0, rotateX: 0 }),
		complex: snap({ opacity: 0, rotateX: 0 }),
		clickReduced: snap({ opacity: 0, rotateX: 0 }),
		click: {
			opacity: [1, 1, 1, 0.9, 0],
			rotateX: [0, -35, -90, -140, -180],
			transition: { duration: 0.85, times: [0, 0.25, 0.5, 0.75, 1], ease: "easeInOut" },
		},
	},
	pageShade: {
		rest: { opacity: 0 },
		hidden: { opacity: 0 },
		drawn: snap({ opacity: 0 }),
		complex: snap({ opacity: 0 }),
		clickReduced: snap({ opacity: 0 }),
		click: { opacity: [0, 0.06, 0.2, 0.3, 0.3], transition: { duration: 0.85, times: [0, 0.25, 0.5, 0.75, 1], ease: "easeInOut" } },
	},
	ring0: ring(0),
	ring1: ring(1),
	/** soft volume: faces, extrusion strips, shadows */
	fill: {
		rest: { opacity: 1 },
		hidden: { opacity: 0 },
		complex: snap({ opacity: 1 }),
		drawn: { opacity: 1, transition: { delay: T_FILL, duration: 0.8, ease: "easeOut" } },
	},
	/** the header's soft shadow on the body only appears once the header has landed */
	hShadow: {
		rest: { opacity: 1 },
		hidden: { opacity: 0 },
		drawn: { opacity: 1, transition: { delay: T_FILL, duration: 0.8, ease: "easeOut" } },
		complex: { opacity: 1, transition: { delay: 1.05, duration: 0.35, ease: "easeOut" } },
	},
	ringFill: {
		rest: { opacity: 1 },
		hidden: { opacity: 0 },
		complex: snap({ opacity: 1 }),
		drawn: { opacity: 1, transition: { delay: T_FILL, duration: 0.8, ease: "easeOut" } },
	},
	dotFill: {
		rest: { opacity: 1 },
		hidden: { opacity: 0 },
		complex: snap({ opacity: 1 }),
		drawn: { opacity: 1, transition: { delay: T_FILL, duration: 0.8, ease: "easeOut" } },
	},
	today: {
		rest: { opacity: 0 },
		hidden: { opacity: 0 },
		drawn: snap({ opacity: 0 }),
		complex: snap({ opacity: 0 }),
		clickReduced: { opacity: [0, 1, 1, 0], transition: { duration: 1.2, times: [0, 0.2, 0.7, 1] } },
		click: { opacity: [0, 1, 1, 0], transition: { delay: T_RIPPLE + TODAY * RIPPLE_STEP, duration: 1.5, times: [0, 0.2, 0.7, 1], ease: "easeInOut" } },
	},
	todayGlow: {
		hidden: { opacity: 0, scale: 0.6 },
		rest: { opacity: 0, scale: 0.6 },
		complex: snap({ opacity: 0, scale: 0.6 }),
		drawn: snap({ opacity: 0, scale: 0.6 }),
		click: {
			opacity: [0, 0.95, 0],
			scale: [0.6, 1.4, 2.3],
			transition: { delay: T_RIPPLE + TODAY * RIPPLE_STEP, duration: 0.9, times: [0, 0.25, 1], ease: "easeOut" },
		},
		clickReduced: { opacity: [0, 0.9, 0], scale: [1.2, 1.6, 1.6], transition: { duration: 0.9, times: [0, 0.3, 1] } },
	},
	sBody: stroke(0.0, 1.1),
	sHeader: stroke(1.0, 0.4),
	sRing0: stroke(1.4, 0.25),
	sRing1: stroke(1.6, 0.25),
};
DOTS.forEach((_, i) => {
	VARIANTS[`dot${i}`] = dotVariants(i);
	VARIANTS[`glint${i}`] = glintVariants(i);
	VARIANTS[`sDot${i}`] = stroke(1.9 + i * 0.18, 0.15);
});

const v = (part: Part): Variants => VARIANTS[part] ?? {};

/* -------------------------------------------------------------------------- */
/* Extrusion                                                                  */
/* -------------------------------------------------------------------------- */

interface ExtrudeProps {
	href: string;
	fill: string;
}

function Extrude({ href, fill }: ExtrudeProps) {
	return (
		<g fill={fill} stroke={fill} strokeLinejoin="round" strokeLinecap="round">
			{LAYERS.map((dy) => (
				<use key={dy} href={href} x={dy * 0.3} y={dy} />
			))}
		</g>
	);
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export function CalendarIcon({
	size = 64,
	className = "",
	inViewType = "complex",
	strokeColor = "#f4f4f4",
	bodyStrokeColor = "#b4b4b4",
	onClick,
	decorative = false,
	plays = 0,
}: CalendarIconProps) {
	const reduceMotion = useReducedMotion() === true;
	const controls = useAnimationControls();
	const ref = useRef<HTMLDivElement>(null);
	const inView = useInView(ref, { once: true, amount: 0.3 });
	const uid = useId().replace(/:/g, "");
	const id = (name: string): string => `${name}-${uid}`;
	const url = (name: string): string => `url(#${id(name)})`;
	const href = (name: string): string => `#${id(name)}`;

	useEffect(() => {
		if (inView && !reduceMotion) void controls.start(inViewType);
	}, [inView, reduceMotion, inViewType, controls]);

	const play = useCallback(() => {
		controls.stop();
		// Parts that the click does not move would stay half built if it cuts the first-view animation short.
		controls.set("rest");
		void controls.start(reduceMotion ? "clickReduced" : "click");
	}, [controls, reduceMotion]);

	useEffect(() => {
		if (plays > 0) play();
	}, [plays, play]);

	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		play();
		onClick?.(event);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		play();
		onClick?.(event);
	};

	const line = { fill: "none", stroke: strokeColor, strokeWidth: STROKE_W, strokeLinecap: "round", strokeLinejoin: "round" } as const;

	const dotRing = (cx: number, cy: number, r: number) => ({ cx, cy, r, fill: "none" }) as const;

	return (
		<m.div
			ref={ref}
			animate={controls}
			style={{ width: size, height: size }}
			tabIndex={decorative ? undefined : 0}
			aria-hidden={decorative || undefined}
			role={decorative ? undefined : "button"}
			initial={reduceMotion ? "rest" : "hidden"}
			onClick={decorative ? undefined : handleClick}
			aria-label={decorative ? undefined : "Calendar"}
			onKeyDown={decorative ? undefined : handleKeyDown}
			whileTap={reduceMotion || decorative ? undefined : { scale: 0.95 }}
			className={
				"relative inline-block shrink-0 rounded-2xl outline-none select-none perspective-[600px]" +
				(decorative ? "" : "cursor-pointer focus-visible:ring-2 focus-visible:ring-amber-300/80") +
				className
			}
		>
			<m.svg variants={v("tilt")} aria-hidden="true" focusable="false" width="100%" height="100%" viewBox={VIEW_BOX} className="block overflow-visible">
				<defs>
					<path id={id("body")} d={BODY_D} strokeWidth={STROKE_W} strokeLinejoin="round" />
					<path id={id("ringL")} d={RING_L_D} strokeWidth={STROKE_W} strokeLinecap="round" />
					<path id={id("ringR")} d={RING_R_D} strokeWidth={STROKE_W} strokeLinecap="round" />

					<clipPath id={id("clipBody")}>
						<path d={BODY_D} />
					</clipPath>
					{/* everything from the body's top edge (outer stroke edge) downward: hides the header while it waits above */}
					<clipPath id={id("clipAbove")}>
						<rect x="-5" y={4 - STROKE_W / 2} width="35" height="35" />
					</clipPath>
					<mask id={id("mBody")} maskUnits="userSpaceOnUse" x="-5" y="-5" width="35" height="35">
						<path d={BODY_D} fill="#fff" />
					</mask>

					<radialGradient id={id("headF")} gradientUnits="userSpaceOnUse" cx="8" cy="3" r="18">
						<stop offset="0" stopColor="#ffffff" />
						<stop offset="0.6" stopColor="#f2f2f2" />
						<stop offset="1" stopColor="#d9d9d9" />
					</radialGradient>
					<radialGradient id={id("bodyF")} gradientUnits="userSpaceOnUse" cx="9" cy="11" r="18">
						<stop offset="0" stopColor="#8c8c8c" />
						<stop offset="0.55" stopColor="#7a7a7a" />
						<stop offset="1" stopColor="#686868" />
					</radialGradient>
					<linearGradient id={id("bodySide")} gradientUnits="userSpaceOnUse" x1="0" y1="6" x2="0" y2="23.5">
						<stop offset="0" stopColor="#484848" />
						<stop offset="1" stopColor="#262626" />
					</linearGradient>
					<linearGradient id={id("metalSide")} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="7.5">
						<stop offset="0" stopColor="#a6a6a6" />
						<stop offset="1" stopColor="#6e6e6e" />
					</linearGradient>
					<linearGradient id={id("ringG")} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="6">
						<stop offset="0" stopColor="#f6f6f6" />
						<stop offset="1" stopColor="#bdbdbd" />
					</linearGradient>
					<linearGradient id={id("lip")} gradientUnits="userSpaceOnUse" x1="0" y1="10.5" x2="0" y2="12">
						<stop offset="0" stopColor="#bcbcbc" />
						<stop offset="1" stopColor="#8e8e8e" />
					</linearGradient>
					{/* white header edge, softer gray body edge, hard switch at the lower edge of the header line (y = 10.75) */}
					<linearGradient id={id("bodyLine")} gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="22">
						<stop offset="0" stopColor={strokeColor} />
						<stop offset="0.375" stopColor={strokeColor} />
						<stop offset="0.375" stopColor={bodyStrokeColor} />
						<stop offset="1" stopColor={bodyStrokeColor} />
					</linearGradient>
					<linearGradient id={id("recess")} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stopColor="#161616" />
						<stop offset="1" stopColor="#484848" />
					</linearGradient>

					<filter id={id("blur")} filterUnits="userSpaceOnUse" x="-5" y="15" width="35" height="14">
						<feGaussianBlur stdDeviation="0.6" />
					</filter>
					<filter id={id("hair")} filterUnits="userSpaceOnUse" x="-5" y="15" width="35" height="14">
						<feGaussianBlur stdDeviation="0.18" />
					</filter>
					<filter id={id("blurS")} filterUnits="userSpaceOnUse" x="-5" y="-5" width="35" height="35">
						<feGaussianBlur stdDeviation="0.8" />
					</filter>
					<filter id={id("glow")} filterUnits="userSpaceOnUse" x="-5" y="-5" width="35" height="35">
						<feGaussianBlur stdDeviation="0.35" />
					</filter>
				</defs>

				{/* contact shadow under the slab */}
				<m.g variants={v("shadow")} style={{ originX: 0.5, originY: 0.5 }}>
					<ellipse cx="12.2" cy="23.9" rx="9.8" ry="1.0" fill="#000" fillOpacity="0.5" filter={url("blur")} />
					<ellipse cx="12" cy="23.6" rx="7.6" ry="0.45" fill="#000" fillOpacity="0.45" filter={url("hair")} />
				</m.g>

				<m.g variants={v("all")} style={{ originX: 0.5, originY: 1 }}>
					{/* body: extrusion + gray face (the outline stroke is layered above the header below) */}
					<m.g variants={v("body")} style={{ originX: 0.5, originY: 1 }}>
						<m.g variants={v("fill")}>
							<Extrude href={href("body")} fill={url("bodySide")} />
							<path d={BODY_D} fill={url("bodyF")} />
						</m.g>
					</m.g>

					{/* recessed day dots (sit in the body, under the header's shadow plane) */}
					{DOTS.map((dot, i) => (
						<m.g key={dot.d} variants={v(`dot${i}` as Part)} style={{ originX: 0.5, originY: 0.5 }}>
							<m.g variants={v("dotFill")}>
								<circle cx={dot.cx} cy={dot.cy} r="1.2" fill={url("recess")} />
								<circle cx={dot.cx + 0.05} cy={dot.cy + 0.1} r="1.0" fill="#000" fillOpacity="0.3" filter={url("hair")} />
							</m.g>
							<m.path variants={v(`sDot${i}` as Part)} d={dot.d} {...line} />
							{i === TODAY && <m.path variants={v("today")} d={dot.d} {...line} stroke="#ffb84d" />}
						</m.g>
					))}

					{/* header band: soft shadow on the body, thin lip, near-white face, header line */}
					<g clipPath={url("clipAbove")}>
						<m.g variants={v("header")} style={{ originX: 0.5, originY: 0 }}>
							<m.g variants={v("fill")}>
								<m.g variants={v("hShadow")} mask={url("mBody")}>
									<rect x="3" y="4.4" width="18" height="6.6" fill="#000" opacity="0.38" filter={url("blurS")} />
								</m.g>
								<g clipPath={url("clipBody")}>
									<rect x="1" y="10.6" width="22" height="0.95" fill={url("lip")} />
									<rect x="1" y="3" width="22" height="7" fill={url("headF")} />
								</g>
							</m.g>
							<m.path variants={v("sHeader")} d={HEADER_LINE_D} {...line} />
						</m.g>
					</g>

					{/* body outline on top of the header (same timing as the body) */}
					<m.g variants={v("body")} style={{ originX: 0.5, originY: 1 }}>
						<rect x="3" y="4" width={18 + DEPTH * 0.3} height={18 + DEPTH} fill="none" />
						<m.path variants={v("sBody")} d={BODY_D} {...line} stroke={url("bodyLine")} />
					</m.g>

					{/* binder rings: metal pins with depth, popping down into the body */}
					{[
						{ part: "ring0", s: "sRing0", ref: "ringL", d: RING_L_D },
						{ part: "ring1", s: "sRing1", ref: "ringR", d: RING_R_D },
					].map((r) => (
						<m.g key={r.part} variants={v(r.part as Part)} style={{ originX: 0.5, originY: 0 }}>
							<m.g variants={v("ringFill")}>
								<Extrude href={href(r.ref)} fill={url("metalSide")} />
							</m.g>
							<m.path variants={v(r.s as Part)} d={r.d} {...line} stroke={url("ringG")} />
						</m.g>
					))}

					{/* glints and the "today" glow ring */}
					{DOTS.map((dot, i) => (
						<m.circle
							style={{ originX: 0.5, originY: 0.5 }}
							{...dotRing(dot.cx, dot.cy, 1.0)}
							variants={v(`glint${i}` as Part)}
							strokeWidth="0.3"
							stroke="#ffffff"
							key={dot.d}
						/>
					))}
					<m.circle
						{...dotRing(DOTS[TODAY]?.cx ?? 12, DOTS[TODAY]?.cy ?? 14, 1.1)}
						style={{ originX: 0.5, originY: 0.5 }}
						variants={v("todayGlow")}
						filter={url("glow")}
						strokeWidth="0.45"
						stroke="#ffb84d"
					/>
				</m.g>
			</m.svg>

			{/* page-turn layer: an HTML sheet hinged on the header's top edge (y = 4), overlaying the SVG pixel-exactly */}
			<m.div variants={v("all")} aria-hidden="true" style={{ originX: 0.5, originY: 1 }} className="pointer-events-none absolute inset-0 transform-3d">
				<m.div variants={v("tilt")} style={{ originX: 0.5, originY: 0.5 }} className="absolute inset-0 transform-3d">
					<m.div variants={v("page")} style={{ transformOrigin: PAGE_ORIGIN }} className="absolute inset-0 backface-hidden transform-3d">
						<svg aria-hidden="true" focusable="false" width="100%" height="100%" viewBox={VIEW_BOX} className="block overflow-visible">
							<defs>
								<clipPath id={id("clipPage")}>
									<path d={BODY_D} />
								</clipPath>
								<clipPath id={id("clipPageTop")}>
									<rect x="-2" y="-2" width="30" height={10 + STROKE_W / 2 + 2} />
								</clipPath>
								<radialGradient id={id("pageF")} gradientUnits="userSpaceOnUse" cx="8" cy="3" r="18">
									<stop offset="0" stopColor="#ffffff" />
									<stop offset="0.6" stopColor="#f2f2f2" />
									<stop offset="1" stopColor="#d9d9d9" />
								</radialGradient>
								<linearGradient id={id("pageLine")} gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="22">
									<stop offset="0" stopColor={strokeColor} />
									<stop offset="0.375" stopColor={strokeColor} />
									<stop offset="0.375" stopColor={bodyStrokeColor} />
									<stop offset="1" stopColor={bodyStrokeColor} />
								</linearGradient>
							</defs>
							<g clipPath={url("clipPage")}>
								<rect x="1" y="3" width="22" height="7" fill={url("pageF")} />
							</g>
							<g clipPath={url("clipPageTop")}>
								<path d={BODY_D} fill="none" stroke={url("pageLine")} strokeWidth={STROKE_W} strokeLinecap="round" strokeLinejoin="round" />
							</g>
							<g clipPath={url("clipPage")}>
								<path d={HEADER_LINE_D} fill="none" stroke={strokeColor} strokeWidth={STROKE_W} />
								<m.rect variants={v("pageShade")} x="1" y="3" width="22" height="7.2" fill="#000" />
							</g>
						</svg>
					</m.div>
				</m.div>
			</m.div>
		</m.div>
	);
}

export default CalendarIcon;
