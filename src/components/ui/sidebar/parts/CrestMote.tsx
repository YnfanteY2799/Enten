import { LOOP_TIMES, LOOPS, u, type Mote, type MoteGlyph, type MoteKind } from "../utils/crests.ts";
import { easeInOut, m, useAnimationFrame, useMotionValue, useTransform } from "motion/react";
import { CALM_STEPS, calmBeat } from "@/utils/functions/calmBeat.ts";
import { MAPLE } from "./CrestArt.tsx";
import DitherSvg from "./DitherSvg.tsx";
import { useRef } from "react";

import type { ReactElement, ReactNode } from "react";

type CrestMoteProps = { mote: Mote; landing: number };

/** Wings beat on their own short loop, inside the flight path: down and back up in this many seconds. */
const FLAP_S = 0.34;
const FLAP_SLOW_S = 0.48;
const FLAP_TIMES = [0, 0.5, 1];

type Track = { transform: Array<string>; opacity: Array<number>; times: Array<number>; duration: number };

/** Each loop with its pause baked in as a held last frame. Every loop ends unseen, so nothing is drawn for the pause. */
const TRACKS = Object.fromEntries(
	Object.entries(LOOPS).map(([kind, loop]) => {
		const duration = loop.duration + loop.gap;
		const share = loop.duration / duration;
		const track: Track = {
			transform: [...loop.transform, loop.transform[loop.transform.length - 1] ?? "none"],
			opacity: [...loop.opacity, loop.opacity[loop.opacity.length - 1] ?? 0],
			times: [...LOOP_TIMES.map((t) => t * share), 1],
			duration,
		};
		return [kind, track];
	}),
) as Record<MoteKind, Track>;

/**
 * Motes are drawn this much larger than their grid size: at 2px dither cells a smaller glyph is a single dot.
 * Each grows about its own centre, so the placements in `crests.ts` still hold.
 */
const GROW = 1.35;

type Flap = { transform: Array<string>; duration: number };

/** Glyphs whose wings beat. The beat scales the finished sprite, so the dots squash with it. */
const FLAPS: Partial<Record<MoteGlyph, Flap>> = {
	bat: { transform: ["scaleY(1)", "scaleY(0.35)", "scaleY(1)"], duration: FLAP_S },
	swallow: { transform: ["scaleY(1)", "scaleY(0.45)", "scaleY(1)"], duration: FLAP_S },
	butterfly: { transform: ["scaleX(1)", "scaleX(0.25)", "scaleX(1)"], duration: FLAP_SLOW_S },
};

/** What a glyph without wings gets, so the hooks are the same for all of them. */
const NO_FLAP: Flap = { transform: ["scaleY(1)", "scaleY(1)", "scaleY(1)"], duration: 1 };

/**
 * Each glyph as one plain SVG, the source for its dithered sprite.
 * Trap: no gradients or ids. Soft edges are stepped opacity bands, which the dither turns into dot fields.
 */
const SHAPES: Record<MoteGlyph, ReactElement> = {
	petal: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M5 0C8 3 8 7 5 10C2 7 2 3 5 0Z" fill="var(--c)" />
		</svg>
	),
	flake: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M2 3L8 2L8.6 7L2.4 8Z" fill="var(--c)" />
		</svg>
	),
	dot: (
		<svg aria-hidden viewBox="0 0 10 10">
			<circle cx={5} cy={5} r={5} fill="var(--c)" />
		</svg>
	),
	note: (
		<svg aria-hidden viewBox="0 0 10 10">
			<ellipse cx={3.6} cy={8} rx={2.4} ry={1.8} transform="rotate(-20 3.6 8)" fill="var(--c)" />
			<path d="M5.8 7.6V1.2Q9 2.4 9 5" stroke="var(--c)" strokeWidth={1.1} fill="none" strokeLinecap="round" />
		</svg>
	),
	star: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M5 0L6.1 3.9L10 5L6.1 6.1L5 10L3.9 6.1L0 5L3.9 3.9Z" fill="var(--c)" />
		</svg>
	),
	glow: (
		<svg aria-hidden viewBox="0 0 10 10" fill="var(--c)">
			<circle cx={5} cy={5} r={5} opacity={0.22} />
			<circle cx={5} cy={5} r={3.6} opacity={0.45} />
			<circle cx={5} cy={5} r={2.2} />
		</svg>
	),
	streak: (
		<svg aria-hidden viewBox="0 0 10 1" preserveAspectRatio="none" fill="var(--c)">
			<rect width={3.4} height={1} />
			<rect x={3.4} width={3.3} height={1} opacity={0.6} />
			<rect x={6.7} width={3.3} height={1} opacity={0.28} />
		</svg>
	),
	rain: (
		<svg aria-hidden viewBox="0 0 10 10" stroke="var(--c)" strokeWidth={1.8}>
			<path d="M6 0L5.3 3.3" opacity={0.25} />
			<path d="M5.3 3.3L4.6 6.6" opacity={0.55} />
			<path d="M4.6 6.6L3.9 10" />
		</svg>
	),
	leaf: (
		<svg aria-hidden viewBox="-10 -10 20 20">
			<path d={MAPLE} fill="var(--c)" />
		</svg>
	),
	steam: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M5 10C2 7.5 8 5.5 5 3C3.4 1.7 5 .6 6 0" stroke="var(--c)" strokeWidth={1.1} strokeLinecap="round" fill="none" />
		</svg>
	),
	ring: (
		<svg aria-hidden viewBox="0 0 10 10">
			<ellipse cx={5} cy={5} rx={4.5} ry={1.5} stroke="var(--c)" strokeWidth={1} fill="none" />
		</svg>
	),
	seed: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M5 6V9.5M5 6L2.2 3.2M5 6L3.8 1.8M5 6L6.2 1.8M5 6L7.8 3.2" stroke="var(--c)" strokeWidth={0.7} strokeLinecap="round" />
			<circle cx={5} cy={6} r={0.9} fill="var(--c)" />
		</svg>
	),
	feather: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M5 0Q8.2 4 5.6 10H4.4Q1.8 4 5 0Z" fill="var(--c)" />
		</svg>
	),
	bolt: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M6.4 0L2 5.6H5L3 10L8.4 3.8H5.4L7.6 0Z" fill="var(--c)" />
		</svg>
	),
	bat: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path
				d="M5 4.2C4.4 3.4 3.8 3.4 3.4 4L0 2.6L1.2 5.6L2.6 5L3.4 6.6L4.4 5.6L5 6.4L5.6 5.6L6.6 6.6L7.4 5L8.8 5.6L10 2.6L6.6 4C6.2 3.4 5.6 3.4 5 4.2Z"
				fill="var(--c)"
			/>
		</svg>
	),
	swallow: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path d="M0 3.4Q3.6 3.2 5 6Q6.4 3.2 10 3.4Q6.8 4.4 5.4 7.6L5 9.6L4.6 7.6Q3.2 4.4 0 3.4Z" fill="var(--c)" />
		</svg>
	),
	butterfly: (
		<svg aria-hidden viewBox="0 0 10 10">
			<path
				d="M5 5C3 1 0 1 .6 3.6C1 5.4 3 5.6 5 5ZM5 5C7 1 10 1 9.4 3.6C9 5.4 7 5.6 5 5ZM5 5C3.4 6 2 8.6 3.6 8.6C4.6 8.6 5 7 5 5ZM5 5C6.6 6 8 8.6 6.4 8.6C5.4 8.6 5 7 5 5Z"
				fill="var(--c)"
			/>
		</svg>
	),
};

/**
 * One small thing that keeps moving on the crest: a petal, a note, a star.
 * It moves on the calm beat, 30 times a second, as the picture of the sidebar beside it does. Only `transform` and `opacity`
 * change and the mote is a layer of its own, so the dithered sprite is painted once and then only moved.
 * Trap: not a loop of `animate`. The browser runs such a loop by itself and draws the whole window on every frame of the screen
 * for as long as it runs, also through the pause of the loop (`calmBeat.ts` has the numbers).
 *
 * @example
 * ```tsx
 * <CrestMote mote={mote} landing={0.6} />
 * ```
 */
export default function CrestMote({ mote, landing }: CrestMoteProps): ReactNode {
	// Refs
	const startRef = useRef<number | null>(null);

	// Hooks
	const seconds = useMotionValue(0);

	// Constants
	const loop = LOOPS[mote.kind];
	const track = TRACKS[mote.kind];
	const wide = mote.glyph === "streak";
	const size = mote.s * GROW;
	const flap = FLAPS[mote.glyph];
	const wings = flap ?? NO_FLAP;
	const delay = landing + mote.d;
	const ease = loop.linear === true ? undefined : easeInOut;

	// Dependant Hooks
	const progress = useTransform(seconds, (at) => (at <= delay ? 0 : ((at - delay) % track.duration) / track.duration));
	const transform = useTransform(progress, track.times, track.transform, { ease });
	const opacity = useTransform(progress, track.times, track.opacity, { ease });
	const beat = useTransform(seconds, (at) => (at % wings.duration) / wings.duration);
	const flapping = useTransform(beat, FLAP_TIMES, wings.transform, { ease: easeInOut });
	useAnimationFrame(() => {
		const now = calmBeat();
		startRef.current ??= now;
		seconds.set((now - startRef.current) / CALM_STEPS);
	});

	const sprite = (
		<DitherSvg className="absolute inset-0" shade={false}>
			{SHAPES[mote.glyph]}
		</DitherSvg>
	);

	return (
		<m.span
			className="absolute"
			style={{
				right: u(mote.x - size / 2),
				top: u(mote.y - (wide ? 0.6 : size / 2)),
				width: u(size),
				height: u(wide ? 1.2 : size),
				["--c" as string]: `var(--${mote.c})`,
				willChange: "transform, opacity",
				transform,
				opacity,
			}}
		>
			{flap ? (
				<m.span className="absolute inset-0" style={{ transform: flapping, willChange: "transform" }}>
					{sprite}
				</m.span>
			) : (
				sprite
			)}
		</m.span>
	);
}
