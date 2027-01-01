import { isResting } from "@/utils/functions/rest.ts";
import { useEffect, useRef, useState, type RefObject } from "react";
import { FIRST_FRAME, hoppingFrame, playScene, pokedFrame, type KaeruScene } from "./scenes.ts";
import { DISMOUNT, MOUNT, bikeFrame, withBike } from "./bike.ts";
import { FPS, type SceneFrame } from "./acting.ts";
import { useReducedMotion } from "motion/react";
import { THEMES } from "./themes.ts";

import type { KaeruLook } from "./sprites.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";

/** With a bike he comes in `ride` and `dismount` instead of `return`, and gets on it in `mount` before he leaves. */
export type KaeruPhase = "rest" | "croak" | "leave" | "away" | "return" | "ride" | "dismount" | "mount";

/** How long each phase lasts and what follows it. `rest` stays until a poke. */
const NEXT: Record<Exclude<KaeruPhase, "rest">, { to: KaeruPhase; ms: number }> = {
	croak: { to: "rest", ms: 700 },
	leave: { to: "away", ms: 800 },
	away: { to: "return", ms: 1400 },
	return: { to: "rest", ms: 800 },
	ride: { to: "dismount", ms: 1100 },
	dismount: { to: "rest", ms: (DISMOUNT * 1000) / FPS },
	mount: { to: "leave", ms: (MOUNT * 1000) / FPS },
};

/** This many pokes inside the window and he hops off. */
const PATIENCE = 4;
const PATIENCE_MS = 1800;

/** He notices a cursor this near (px), and forgets one that has been still this long. */
const NOTICE = 320;
const FORGET_MS = 2500;

/** Pages he has come to on his bike since the app started. After that it is parked there already. */
const visited = new Set<string>();
/** `Downloads` for `#/Downloads?tab=done`: a tab or another series is the same page. */
const pageNow = (): string => window.location.hash.split(/[/?]/)[1] ?? "";

/** What he does as he mounts. */
function firstPhase({ reduce, rides, arriving }: { reduce: boolean; rides: boolean; arriving: boolean }): KaeruPhase {
	if (reduce || (rides && visited.has(pageNow()))) return "rest";
	if (arriving) return "away";
	return rides ? "ride" : "rest";
}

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

	// Constants
	const rides = THEMES[palette].bike !== undefined;

	// State
	const [phase, setPhase] = useState<KaeruPhase>(() => firstPhase({ reduce, rides, arriving }));
	const [step, setStep] = useState<number>(0);
	const [croaks, setCroaks] = useState(0);
	const [seed] = useState(() => Math.floor(Math.random() * 1000));
	const [clock, setClock] = useState<{ frame: number; cursor: KaeruLook | null }>({ frame: FIRST_FRAME[scene], cursor: null });

	// Constants
	const here = phase === "rest" || phase === "croak";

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
		if (phase === "ride") visited.add(pageNow());
		const { to, ms } = NEXT[phase];
		const timer = window.setTimeout(() => {
			setStep(0);
			setPhase(to === "return" && rides ? "ride" : to);
		}, ms);
		return (): void => window.clearTimeout(timer);
	}, [phase, croaks, rides]);

	useEffect(() => {
		if (reduce) return;
		const timer = window.setInterval(() => {
			if (document.hidden || isResting()) return;
			const cursor = cursorSideRef.current();
			setStep((last) => last + 1);
			// His scene starts once he is there.
			setClock((last) => ({ frame: here ? last.frame + 1 : last.frame, cursor }));
		}, 1000 / FPS);
		return (): void => window.clearInterval(timer);
	}, [reduce, here]);

	// Functions
	function poke(): void {
		if (phase !== "rest" && phase !== "croak") return;
		const now = performance.now();
		pokesRef.current = [...pokesRef.current.filter((at) => now - at < PATIENCE_MS), now];
		if (!reduce && pokesRef.current.length >= PATIENCE) {
			pokesRef.current = [];
			// No croak left in the air behind him.
			setCroaks(0);
			setStep(0);
			setPhase(rides ? "mount" : "leave");
			return;
		}
		setCroaks((count) => count + 1);
		setPhase("croak");
	}

	// Constants
	const played = playScene(scene, { frame: clock.frame, seed, night, palette });
	const frame: SceneFrame = !played.busy && clock.cursor ? { ...played, look: clock.cursor } : played;

	const heading = from === "right" ? -1 : 1;

	if (rides && (phase === "ride" || phase === "dismount" || phase === "mount" || phase === "leave"))
		return { phase, croaks, poke, frame: bikeFrame(frame, palette, phase, step, heading) };
	if (phase === "leave" || phase === "return")
		return { phase, croaks, poke, frame: hoppingFrame(frame, palette, phase === "return" && from === "right" ? -1 : 1) };
	if (phase === "croak") return { phase, croaks, poke, frame: withBike(pokedFrame(frame, scene, croaks, palette), palette, heading) };
	return { phase, croaks, poke, frame: withBike(frame, palette, heading) };
}
