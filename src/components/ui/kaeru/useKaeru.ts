import { isResting } from "@/utils/functions/rest.ts";
import { useEffect, useRef, useState, type RefObject } from "react";
import { FIRST_FRAME, hoppingFrame, playScene, pokedFrame, type KaeruScene } from "./scenes.ts";
import { FPS, type SceneFrame } from "./acting.ts";
import { useReducedMotion } from "motion/react";

import type { KaeruLook } from "./sprites.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";

export type KaeruPhase = "rest" | "croak" | "leave" | "away" | "return";

/** How long each phase lasts and what follows it. `rest` stays until a poke. */
const NEXT: Record<Exclude<KaeruPhase, "rest">, { to: KaeruPhase; ms: number }> = {
	croak: { to: "rest", ms: 700 },
	leave: { to: "away", ms: 800 },
	away: { to: "return", ms: 1400 },
	return: { to: "rest", ms: 800 },
};

/** This many pokes inside the window and he hops off. */
const PATIENCE = 4;
const PATIENCE_MS = 1800;

/** He notices a cursor this near (px), and forgets one that has been still this long. */
const NOTICE = 320;
const FORGET_MS = 2500;

type Kaeru = { phase: KaeruPhase; frame: SceneFrame; croaks: number; poke: () => void };

/** Which way the cursor is from him, or null when it is far off or has not moved for a while. */
function useCursorSide(ref: RefObject<HTMLElement | null>, enabled: boolean): () => KaeruLook | null {
	// Refs
	const cursorRef = useRef({ x: 0, y: 0, at: Number.NEGATIVE_INFINITY });

	// Effects
	useEffect(() => {
		if (!enabled) return;
		const onMove = (event: PointerEvent): void => {
			cursorRef.current = { x: event.clientX, y: event.clientY, at: performance.now() };
		};
		window.addEventListener("pointermove", onMove, { passive: true });
		return (): void => window.removeEventListener("pointermove", onMove);
	}, [enabled]);

	return () => {
		const { x, y, at } = cursorRef.current;
		const box = ref.current?.getBoundingClientRect();
		if (!box || performance.now() - at > FORGET_MS) return null;
		const dx = x - (box.left + box.width / 2);
		const dy = y - (box.top + box.height / 2);
		if (Math.hypot(dx, dy) > NOTICE) return null;
		return [Math.abs(dx) < 24 ? 0 : Math.sign(dx), dy < -24 ? -1 : 1];
	};
}

/**
 * What Kaeru is doing: plays his scene the way the palette has it, looks at the cursor when he has nothing better to watch, croaks when poked, and hops off for a moment when
 * poked too much.
 *
 * With reduced motion he holds the scene's first frame and only answers a poke.
 *
 * @param night A dark page. He has other acts for it.
 * @param arriving Starts away and hops in a moment after he mounts, once the page has settled.
 */
export default function useKaeru(
	scene: KaeruScene,
	ref: RefObject<HTMLElement | null>,
	{ palette, night, arriving = false, from = "left" }: { palette: EntenPalette; night: boolean; arriving?: boolean; from?: "left" | "right" },
): Kaeru {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const cursorSide = useCursorSide(ref, !reduce);

	// State
	const [phase, setPhase] = useState<KaeruPhase>(arriving && !reduce ? "away" : "rest");
	const [croaks, setCroaks] = useState(0);
	const [seed] = useState(() => Math.floor(Math.random() * 1000));
	const [clock, setClock] = useState<{ frame: number; cursor: KaeruLook | null }>({ frame: FIRST_FRAME[scene], cursor: null });

	// Refs
	const pokesRef = useRef<Array<number>>([]);
	const cursorSideRef = useRef(cursorSide);

	// Effects
	useEffect(() => {
		cursorSideRef.current = cursorSide;
	});

	// `croaks` is here so that a poke during a croak starts its time again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above
	useEffect(() => {
		if (phase === "rest") return;
		const { to, ms } = NEXT[phase];
		const timer = window.setTimeout(() => setPhase(to), ms);
		return (): void => window.clearTimeout(timer);
	}, [phase, croaks]);

	useEffect(() => {
		if (reduce) return;
		const timer = window.setInterval(() => {
			if (document.hidden || isResting()) return;
			const cursor = cursorSideRef.current();
			setClock((last) => ({ frame: last.frame + 1, cursor }));
		}, 1000 / FPS);
		return (): void => window.clearInterval(timer);
	}, [reduce]);

	// Functions
	function poke(): void {
		if (phase !== "rest" && phase !== "croak") return;
		const now = performance.now();
		pokesRef.current = [...pokesRef.current.filter((at) => now - at < PATIENCE_MS), now];
		if (!reduce && pokesRef.current.length >= PATIENCE) {
			pokesRef.current = [];
			// No croak left in the air behind him.
			setCroaks(0);
			setPhase("leave");
			return;
		}
		setCroaks((count) => count + 1);
		setPhase("croak");
	}

	// Constants
	const played = playScene(scene, { frame: clock.frame, seed, night, palette });
	const frame: SceneFrame = !played.busy && clock.cursor ? { ...played, look: clock.cursor } : played;

	if (phase === "leave" || phase === "return")
		return { phase, croaks, poke, frame: hoppingFrame(frame, palette, phase === "return" && from === "right" ? -1 : 1) };
	if (phase === "croak") return { phase, croaks, poke, frame: pokedFrame(frame, scene, croaks, palette) };
	return { phase, croaks, poke, frame };
}
