import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

import type { KaeruEyes, KaeruLook, KaeruPose } from "./sprites.ts";

/** idle: content, blinks. empty: looks around for something. error: flat on the floor. */
export type KaeruMood = "idle" | "empty" | "error";
export type KaeruPhase = "rest" | "croak" | "leave" | "away" | "return";

/** How long each phase lasts and what follows it. `rest` stays until a poke. */
const NEXT: Record<Exclude<KaeruPhase, "rest">, { to: KaeruPhase; ms: number }> = {
	croak: { to: "rest", ms: 420 },
	leave: { to: "away", ms: 800 },
	away: { to: "return", ms: 1400 },
	return: { to: "rest", ms: 800 },
};

/** This many pokes inside the window and it hops off. */
const PATIENCE = 4;
const PATIENCE_MS = 1800;

const BLINK_MS = 130;
/** Chance that a move is a glance and not a blink. */
const GLANCE: Record<KaeruMood, number> = { idle: 0.25, empty: 0.65, error: 0 };

type Kaeru = { phase: KaeruPhase; pose: KaeruPose; eyes: KaeruEyes; look: KaeruLook; croaks: number; poke: () => void };

/**
 * What Kaeru is doing: blinks and glances by itself, croaks when poked, and hops off for a moment when poked too much.
 *
 * With reduced motion it holds still and only answers a poke.
 */
export default function useKaeru(mood: KaeruMood): Kaeru {
	// State
	const [phase, setPhase] = useState<KaeruPhase>("rest");
	const [croaks, setCroaks] = useState(0);
	const [look, setLook] = useState<KaeruLook>(0);
	const [blinking, setBlinking] = useState(false);

	// Refs
	const pokesRef = useRef<Array<number>>([]);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	// `croaks` is here so that a poke during a croak starts its time again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above
	useEffect(() => {
		if (phase === "rest") return;
		const { to, ms } = NEXT[phase];
		const timer = window.setTimeout(() => setPhase(to), ms);
		return (): void => window.clearTimeout(timer);
	}, [phase, croaks]);

	useEffect(() => {
		if (reduce || mood === "error") return;
		let timer = 0;
		const wait = (): void => {
			timer = window.setTimeout(move, 1200 + Math.random() * 2400);
		};
		const move = (): void => {
			if (Math.random() < GLANCE[mood]) {
				setLook((last) => (last === 0 ? (Math.random() < 0.5 ? -1 : 1) : 0));
				wait();
				return;
			}
			setBlinking(true);
			timer = window.setTimeout(() => {
				setBlinking(false);
				wait();
			}, BLINK_MS);
		};
		wait();
		return (): void => {
			window.clearTimeout(timer);
			setBlinking(false);
			setLook(0);
		};
	}, [mood, reduce]);

	// Functions
	function poke(): void {
		if (phase !== "rest" && phase !== "croak") return;
		const now = performance.now();
		pokesRef.current = [...pokesRef.current.filter((at) => now - at < PATIENCE_MS), now];
		if (!reduce && pokesRef.current.length >= PATIENCE) {
			pokesRef.current = [];
			// No croak left in the air behind it.
			setCroaks(0);
			setPhase("leave");
			return;
		}
		setCroaks((count) => count + 1);
		setPhase("croak");
	}

	const hopping = phase === "leave" || phase === "return";
	const down = mood === "error" && !hopping;
	return {
		phase,
		look,
		croaks,
		poke,
		pose: hopping ? "hop" : down ? "flop" : phase === "croak" ? "puff" : "sit",
		// Knocked out, it opens its eyes for a poke.
		eyes: down && phase !== "croak" ? "crossed" : blinking ? "closed" : "open",
	};
}
