import { KAERU_COLS, KAERU_ROWS, drawKaeru, type Ink } from "./sprites.ts";
import useKaeru, { type KaeruMood, type KaeruPhase } from "./useKaeru.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { TargetAndTransition } from "motion/react";
import type { ReactNode } from "react";

/** The brand icon's vermilion, washi and sumi (`Icons/Brand/art/palette.ts`), light and dark. */
const INKS: Record<Ink, string> = {
	H: "fill-[#d23a1f] dark:fill-[#ee4b2c]",
	B: "fill-[#b32d18] dark:fill-[#cc3a22]",
	K: "fill-[#9e261a] dark:fill-[#b73521]",
	F: "fill-[#e2563a] dark:fill-[#f87556]",
	// Deeper than the washi in light, or the belly is the colour of the page.
	L: "fill-[#f2c79c] dark:fill-[#ebe3cf]",
	E: "fill-[#fbf6ea] dark:fill-[#f6edd9]",
	M: "fill-[#4d0a08] dark:fill-[#3a0806]",
	P: "fill-[#191816] dark:fill-[#08080b]",
};

/** Screen pixels per sprite pixel. Whole, so the squares stay sharp. */
const SCALE = 4;

const HOPS = { duration: 0.8, ease: "easeInOut" } as const;

/** Off to the right in two hops, back in from the left. */
const MOVES: Record<KaeruPhase, TargetAndTransition> = {
	rest: { x: 0, y: 0, opacity: 1, transition: { duration: 0 } },
	croak: { x: 0, y: [0, -SCALE, 0], opacity: 1, transition: { duration: 0.22 } },
	leave: { x: [0, 28, 56, 84, 112], y: [0, -26, 0, -20, 0], opacity: [1, 1, 1, 0.8, 0], transition: HOPS },
	away: { x: 112, y: 0, opacity: 0, transition: { duration: 0 } },
	return: { x: [-112, -84, -56, -28, 0], y: [0, -20, 0, -26, 0], opacity: [0, 0.8, 1, 1, 1], transition: HOPS },
};

/**
 * Kaeru (蛙 frog, 帰る to return), Enten's mascot. Poke it and it croaks; poke it four times quickly and it hops off, then comes back.
 *
 * Trap: one on screen at a time, and never over a video or a manga page.
 *
 * @example
 * ```tsx
 * <Kaeru mood="empty" />
 * ```
 */
export default function Kaeru({ mood = "idle", className }: { mood?: KaeruMood; className?: string }): ReactNode {
	// Hooks
	const t = useT();
	const { phase, pose, eyes, look, croaks, poke } = useKaeru(mood);

	return (
		<button
			type="button"
			onClick={poke}
			data-kaeru={mood}
			data-kaeru-phase={phase}
			aria-label={t("kaeru.poke")}
			className={cn(FOCUS_RING, "relative cursor-pointer touch-manipulation rounded-xl select-none", className)}
		>
			<m.span className="block" initial={false} animate={MOVES[phase]}>
				<svg
					aria-hidden="true"
					className="block"
					shapeRendering="crispEdges"
					width={KAERU_COLS * SCALE}
					height={KAERU_ROWS * SCALE}
					viewBox={`0 0 ${KAERU_COLS} ${KAERU_ROWS}`}
				>
					{drawKaeru(pose, eyes, look, mood === "empty" ? "flat" : "smile").map(([ink, path], index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the layers are a fixed stack, and an ink can come twice
						<path key={index} d={path} className={INKS[ink]} />
					))}
				</svg>
			</m.span>
			{croaks > 0 && (
				<m.span
					key={croaks}
					aria-hidden="true"
					initial={{ opacity: 0, y: 4 }}
					animate={{ opacity: [0, 1, 1, 0], y: -10 }}
					transition={{ duration: 0.9, ease: "easeOut" }}
					className="pointer-events-none absolute -top-1 left-full text-[13px] font-medium whitespace-nowrap text-muted-foreground"
				>
					{mood === "error" ? "ケロ…" : "ケロ!"}
				</m.span>
			)}
		</button>
	);
}
