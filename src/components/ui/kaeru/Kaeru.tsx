import { KAERU_COLS, KAERU_ROWS, SCALE, drawBody, drawHead, drawSword, headAt, type Ink, type Layer } from "./sprites.ts";
import useResolvedDark from "@/components/ui/theme/useResolvedDark.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import useAppPalette from "@/utils/hooks/useAppPalette.ts";
import useKaeru, { type KaeruPhase } from "./useKaeru.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { PresenceContext, m, useReducedMotion } from "motion/react";
import { croakTo, flightFrame, type KaeruScene } from "./scenes.ts";
import { THEMES } from "./themes.ts";
import { inksFor } from "./inks.ts";
import useFlight from "./useFlight.ts";
import { createPortal } from "react-dom";
import { useRef } from "react";

import type { TargetAndTransition } from "motion/react";
import type { SceneFrame } from "./acting.ts";
import type { ReactNode } from "react";

const HOPS = { duration: 0.8, ease: "easeInOut" } as const;

/** Off to the right in two hops, back in from the left. */
const MOVES: Record<KaeruPhase, TargetAndTransition> = {
	rest: { x: 0, y: 0, opacity: 1, transition: { duration: 0 } },
	croak: { x: 0, y: [0, -SCALE, 0], opacity: 1, transition: { duration: 0.22 } },
	leave: { x: [0, 28, 56, 84, 112], y: [0, -26, 0, -20, 0], opacity: [1, 1, 1, 0.8, 0], transition: HOPS },
	away: { x: 112, y: 0, opacity: 0, transition: { duration: 0 } },
	// From the left. `from` can mirror it.
	return: { x: [-112, -84, -56, -28, 0], y: [0, -20, 0, -26, 0], opacity: [0, 0.8, 1, 1, 1], transition: HOPS },
	// On his bike: fast, and then the brake.
	ride: { x: [-300, 0], y: 0, opacity: [0, 1, 1, 1], transition: { duration: 1.1, ease: [0.16, 0.8, 0.3, 1] } },
	dismount: { x: 0, y: 0, opacity: 1, transition: { duration: 0 } },
	mount: { x: 0, y: 0, opacity: 1, transition: { duration: 0 } },
};

const RIDE_OFF: TargetAndTransition = { x: [0, -8, 240], y: 0, opacity: [1, 1, 0], transition: { duration: 0.8, ease: "easeIn" } };
const RIDE_FROM_RIGHT: TargetAndTransition = { ...MOVES.ride, x: [140, 0] };

const RETURN_FROM_RIGHT: TargetAndTransition = { ...MOVES.return, x: [112, 84, 56, 28, 0] };

/** What moves him in this phase. `bike`: he has one. */
function moveOf(phase: KaeruPhase, from: "left" | "right", bike: boolean): TargetAndTransition {
	if (phase === "leave" && bike) return RIDE_OFF;
	if (from === "left") return MOVES[phase];
	return phase === "return" ? RETURN_FROM_RIGHT : phase === "ride" ? RIDE_FROM_RIGHT : MOVES[phase];
}

type Inks = Record<Ink, string>;

function Pixels({ layers, inks }: { layers: ReadonlyArray<Layer>; inks: Inks }): ReactNode {
	return layers.map(([ink, path], index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the layers are a stack, and an ink can come twice
		<path key={index} d={path} style={{ fill: inks[ink] }} />
	));
}

/** How far his things may reach, in sprite pixels: the text starts under the ground, and nothing flies off into the next panel. */
const AIR = { left: -44, right: 70, top: -40 };

/** What is around him, cut off at the ground and at the edges of his air. */
function Around({ layers, inks }: { layers: ReadonlyArray<Layer>; inks: Inks }): ReactNode {
	const box = { x: AIR.left, y: AIR.top, width: AIR.right - AIR.left, height: KAERU_ROWS - AIR.top };
	return (
		<svg aria-hidden="true" {...box} viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} overflow="hidden">
			<Pixels layers={layers} inks={inks} />
		</svg>
	);
}

/**
 * One frame of Kaeru with his things. They may reach outside the box, which is only as big as he is.
 *
 * @example
 * ```tsx
 * <KaeruArt frame={playScene("fishing", { frame: 4, seed: 0, night: false, palette: "shu" })} inks={inksFor("shu", false)} />
 * ```
 */
export function KaeruArt({ frame, inks }: { frame: SceneFrame; inks: Inks }): ReactNode {
	// Constants
	const sword = drawSword(frame);

	return (
		<svg
			aria-hidden="true"
			className="block overflow-visible"
			shapeRendering="crispEdges"
			width={KAERU_COLS * SCALE}
			height={KAERU_ROWS * SCALE}
			viewBox={`0 0 ${KAERU_COLS} ${KAERU_ROWS}`}
		>
			<Around layers={frame.behind} inks={inks} />
			{frame.bike && !frame.bike.over && <Pixels layers={frame.bike.layers} inks={inks} />}
			<g transform={`translate(${frame.shift ?? 0} ${-frame.lift})`}>
				{frame.outfit?.hair && frame.pose !== "flop" && (
					<g transform={`translate(${headAt(frame).join(" ")})`}>
						<Pixels layers={frame.outfit.hair.back} inks={inks} />
					</g>
				)}
				{frame.slung.length > 0 && frame.pose !== "flop" && (
					<g transform={`translate(${headAt(frame).join(" ")})`}>
						<Pixels layers={frame.slung} inks={inks} />
					</g>
				)}
				<Pixels layers={sword.sheath} inks={inks} />
				<g transform={frame.mirror ? `matrix(-1 0 0 1 ${KAERU_COLS} 0)` : undefined}>
					<Pixels layers={drawBody(frame)} inks={inks} />
				</g>
				{!frame.drawn && <Pixels layers={sword.grip} inks={inks} />}
				<g transform={`translate(${headAt(frame).join(" ")})`}>
					<Pixels layers={drawHead(frame)} inks={inks} />
					{frame.outfit?.hair && <Pixels layers={frame.pose === "back" ? frame.outfit.hair.away : frame.outfit.hair.front} inks={inks} />}
					{frame.outfit?.collar && <Pixels layers={frame.outfit.collar} inks={inks} />}
					<g transform={frame.loose ? `translate(0 ${-frame.loose})` : undefined}>
						<Pixels layers={frame.worn} inks={inks} />
					</g>
				</g>
				<Pixels layers={frame.held} inks={inks} />
			</g>
			{frame.bike?.over && <Pixels layers={frame.bike.layers} inks={inks} />}
			<Around layers={frame.props} inks={inks} />
		</svg>
	);
}

type KaeruProps = {
	scene?: KaeruScene;
	/** Hops in a moment after it mounts. */
	arriving?: boolean;
	/** The side it hops in from. It always leaves to the right, so `right` keeps it off whatever is on its left. */
	from?: "left" | "right";
	className?: string;
};

/**
 * Kaeru (蛙 frog, 帰る to return), Enten's mascot. Poke him and he croaks; poke him four times quickly and he hops off, then comes
 * back. Pick him up and he dangles; let go up high and he comes down the way the palette has it, then hops home.
 *
 * He takes after the palette: his colours (`inks.ts`), what he wears, what drifts around him, what slows his fall (`falls.ts`), two acts
 * he does nowhere else, one for a light page and one for a dark one (`themes.ts`), and what turns up in his stories (`casts.ts`, `timers.ts`).
 *
 * Trap: one on screen at a time, and never over a video or a manga page.
 *
 * @example
 * ```tsx
 * <Kaeru scene="fishing" />
 * ```
 */
export default function Kaeru({ scene = "idle", arriving = false, from = "left", className }: KaeruProps): ReactNode {
	// Refs
	const buttonRef = useRef<HTMLButtonElement>(null);

	// Hooks
	const t = useT();
	const palette = useAppPalette();
	const night = useResolvedDark(useTheme().theme);
	const { phase, frame, croaks, poke } = useKaeru(scene, buttonRef, { palette, night, arriving, from });
	const { flight, x, y, grab, wasGrabbed } = useFlight(buttonRef, {
		enabled: phase === "rest" || phase === "croak",
		reduce: Boolean(useReducedMotion()),
		way: THEMES[palette].fall,
	});

	// Constants
	const inks = inksFor(palette, night);

	return (
		<button
			ref={buttonRef}
			type="button"
			onPointerDown={grab}
			onClick={(): void => {
				if (!wasGrabbed()) poke();
			}}
			data-kaeru={scene}
			data-kaeru-palette={palette}
			data-kaeru-phase={phase}
			aria-label={t("kaeru.poke")}
			className={cn(FOCUS_RING, "relative cursor-grab touch-none rounded-xl select-none", className)}
		>
			{/* On its own: a page that skips its first animation would skip the way he comes in. */}
			<PresenceContext.Provider value={null}>
				<m.span className="block" initial={(arriving || phase === "ride") && { opacity: 0 }} animate={moveOf(phase, from, THEMES[palette].bike !== undefined)}>
					<span className={cn("block", flight && "invisible")}>
						<KaeruArt frame={frame} inks={inks} />
					</span>
					{/* He is in the air. His bike is not. */}
					{flight && frame.bike && (
						<svg
							aria-hidden="true"
							shapeRendering="crispEdges"
							viewBox={`0 0 ${KAERU_COLS} ${KAERU_ROWS}`}
							className="absolute inset-0 size-full overflow-visible"
						>
							<Pixels layers={frame.bike.layers} inks={inks} />
						</svg>
					)}
				</m.span>
			</PresenceContext.Provider>
			{croaks > 0 && (
				<m.span
					key={croaks}
					aria-hidden="true"
					initial={{ opacity: 0, y: 4 }}
					animate={{ opacity: [0, 1, 1, 0], y: -10 }}
					transition={{ duration: 0.9, ease: "easeOut" }}
					className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 text-[13px] font-medium whitespace-nowrap text-muted-foreground"
				>
					{croakTo(scene, croaks)}
				</m.span>
			)}
			{flight &&
				// On the page itself, or the edges of the panels cut him off.
				createPortal(
					<m.div
						style={{ x, y }}
						aria-hidden="true"
						data-kaeru-flight={flight.stage}
						className={cn("fixed top-0 left-0 z-40 touch-none select-none", flight.stage === "held" ? "cursor-grabbing" : "cursor-grab")}
					>
						<KaeruArt frame={flightFrame(frame, flight, palette)} inks={inks} />
					</m.div>,
					document.body,
				)}
		</button>
	);
}
