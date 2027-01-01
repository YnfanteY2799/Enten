import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { KAERU_COLS, KAERU_ROWS, SCALE } from "./sprites.ts";
import { useMotionValue, type MotionValue } from "motion/react";
import { FPS } from "./acting.ts";

import type { Fall } from "./falls.ts";

/** held: by the head. falling. opening, gliding: what the palette has to bring him down. landed. homeward: hopping back to his place. */
export type FlightStage = "held" | "falling" | "opening" | "gliding" | "landed" | "homeward";
export type Flight = {
	stage: FlightStage;
	/** The side his legs swing out to, or the way he is going when he is homeward. */
	lean: -1 | 0 | 1;
	/** Something slows him down, or did until he landed. */
	chute: boolean;
	/** Frames in this stage. */
	at: number;
	/** Sprite rows between his feet and the floor while he is slowed down. It stops at `NEAR`, but not for a fall that is `late`. */
	gap: number;
};

const WIDTH = KAERU_COLS * SCALE;
const HEIGHT = KAERU_ROWS * SCALE;

/** Pixels the pointer moves before a poke becomes a grab. */
const GRIP = 6;
/** Falls longer than this (px) get slowed down. */
const CHUTE_DROP = 150;
/** He falls this long (s) before he does something about it. */
const CORD_AFTER = 0.18;
const OPENING = 0.16;
const LANDED = 0.5;
/** px/s², then px/s. */
const GRAVITY = 1900;
const GLIDE = 120;
const SWAY = 34;
/** A late fall is braked this near the floor (px), and sooner by what he needs to slow down. */
const LATE = 130;
const BRAKE = 9;
const THROW = 520;
/** One hop on the way home. */
const HOP_PX = 80;
const HOP_SECONDS = 0.24;
const HOP_HEIGHT = 26;
const MAX_HOPS = 8;
/** Room between him and the edges of the window. */
const EDGE = 8;

type Body = {
	stage: FlightStage;
	/** Seconds in this stage. */
	age: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	floor: number;
	/** Where the pointer wants him, while he is held. */
	hand: { x: number; y: number };
	/** Where the walk home started. */
	from: { x: number; y: number };
	hops: number;
};

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Rows. Farther from the floor than this, nothing he has reaches it. */
const NEAR = 24;
const gapOf = ({ floor, y }: Body, { late }: Fall): number => Math.min(late ? Number.POSITIVE_INFINITY : NEAR, Math.max(0, Math.round((floor - y) / SCALE)));

type UseFlight = {
	/** Null while he is in his place. */
	flight: Flight | null;
	/** His top left corner in the window. */
	x: MotionValue<number>;
	y: MotionValue<number>;
	/** `onPointerDown` for him, in his place or in the air. */
	grab: (event: ReactPointerEvent) => void;
	/** True during the click that the browser sends when a grab ends. */
	wasGrabbed: () => boolean;
};

/**
 * Picks Kaeru up, drops him and brings him home.
 *
 * Dropped over his place he falls to its level, dropped under it he falls to the bottom of the window. A long fall is slowed down
 * the way the palette has it (`falls.ts`), and he can be caught again on the way. With reduced motion he is back in his place as soon as you let go.
 *
 * @param homeRef The element that keeps his place while he is out.
 */
export default function useFlight(
	homeRef: RefObject<HTMLElement | null>,
	{ enabled, reduce, way }: { enabled: boolean; reduce: boolean; way: Fall },
): UseFlight {
	// State
	const [flight, setFlight] = useState<Flight | null>(null);

	// Hooks
	const x = useMotionValue(0);
	const y = useMotionValue(0);

	// Refs
	const bodyRef = useRef<Body | null>(null);
	const grabbedRef = useRef(false);
	const releaseRef = useRef<(() => void) | null>(null);

	// Constants
	const flying = flight !== null;

	// Effects
	useEffect(() => (): void => releaseRef.current?.(), []);

	useEffect(() => {
		if (!flying) return;
		let last = performance.now();
		let request = 0;

		const enter = (body: Body, stage: FlightStage): void => {
			const chute = stage === "opening" || stage === "gliding" || (stage === "landed" && body.stage !== "falling");
			body.stage = stage;
			body.age = 0;
			setFlight({ stage, lean: 0, chute, at: 0, gap: chute ? gapOf(body, way) : 0 });
		};
		const lean = (next: Flight["lean"]): void => setFlight((now) => (now && now.lean !== next ? { ...now, lean: next } : now));
		const tick = (body: Body): void => {
			const at = Math.floor(body.age * FPS);
			const gap = body.stage === "opening" || body.stage === "gliding" ? gapOf(body, way) : 0;
			setFlight((now) => (now && (now.at !== at || now.gap !== gap) ? { ...now, at, gap } : now));
		};
		/** Time to slow down? */
		const due = ({ stage, vy, age, floor, y: top }: Body): boolean =>
			stage === "falling" &&
			vy > 0 &&
			age > CORD_AFTER &&
			(way.late ? floor - top > CHUTE_DROP / 2 && floor - top < LATE + vy / BRAKE : floor - top > CHUTE_DROP);

		/** One step of the fall, slowed down or not. */
		const fall = (body: Body, dt: number): void => {
			if (body.stage === "falling") body.vy += GRAVITY * dt;
			else body.vy += ((way.speed ?? GLIDE) - body.vy) * Math.min(1, dt * BRAKE);
			body.vx *= Math.max(0, 1 - dt * 1.6);
			const sway = body.stage === "gliding" ? Math.cos(body.age * 2.4) * (way.sway ?? SWAY) : 0;
			body.x = clamp(body.x + (body.vx + sway) * dt, EDGE, window.innerWidth - WIDTH - EDGE);
			body.y += body.vy * dt;
			if (body.stage === "gliding") lean(sway > 12 ? -1 : sway < -12 ? 1 : 0);
			if (body.y >= body.floor) {
				body.y = body.floor;
				enter(body, "landed");
			} else if (due(body)) enter(body, "opening");
			else if (body.stage === "opening" && body.age > OPENING) enter(body, "gliding");
		};

		const step = (now: number): void => {
			const body = bodyRef.current;
			const home = homeRef.current?.getBoundingClientRect();
			if (!body || !home) return;
			// A tab that was hidden comes back with one huge step.
			const dt = Math.min(0.032, (now - last) / 1000);
			last = now;
			body.age += dt;

			if (body.stage === "held") {
				// He trails the hand a little, and his legs trail him.
				const pull = 1 - Math.exp(-dt / 0.04);
				const dx = (body.hand.x - body.x) * pull;
				const dy = (body.hand.y - body.y) * pull;
				body.x += dx;
				body.y += dy;
				if (dt > 0) {
					body.vx += (dx / dt - body.vx) * 0.3;
					body.vy += (dy / dt - body.vy) * 0.3;
				}
				lean(body.vx > 140 ? -1 : body.vx < -140 ? 1 : 0);
			} else if (body.stage === "landed") {
				if (body.age > LANDED) {
					body.from = { x: body.x, y: body.y };
					body.hops = clamp(Math.round(Math.hypot(home.left - body.x, home.top - body.y) / HOP_PX), 1, MAX_HOPS);
					enter(body, "homeward");
				}
			} else if (body.stage === "homeward") {
				const done = Math.min(1, body.age / (body.hops * HOP_SECONDS));
				lean(home.left < body.from.x ? -1 : 1);
				// Toward where his place is now: the page may have scrolled.
				body.x = body.from.x + (home.left - body.from.x) * done;
				body.y = body.from.y + (home.top - body.from.y) * done - Math.abs(Math.sin(done * body.hops * Math.PI)) * HOP_HEIGHT;
				if (done === 1) {
					bodyRef.current = null;
					setFlight(null);
					return;
				}
			} else fall(body, dt);
			tick(body);

			x.set(Math.round(body.x));
			y.set(Math.round(body.y));
			request = requestAnimationFrame(step);
		};
		request = requestAnimationFrame(step);
		return (): void => cancelAnimationFrame(request);
	}, [flying, homeRef, way, x, y]);

	// Functions
	function hold(clientX: number, clientY: number): void {
		const home = homeRef.current?.getBoundingClientRect();
		if (!home) return;
		// By the head.
		const hand = { x: clientX - WIDTH / 2, y: clientY - SCALE * 3 };
		const body = bodyRef.current ?? { x: home.left, y: home.top, vx: 0, vy: 0, floor: 0, from: hand, hops: 1 };
		bodyRef.current = { ...body, stage: "held", age: 0, vx: 0, vy: 0, hand };
		x.set(body.x);
		y.set(body.y);
		grabbedRef.current = true;
		setFlight({ stage: "held", lean: 0, chute: false, at: 0, gap: 0 });
	}

	function drop(): void {
		const body = bodyRef.current;
		const home = homeRef.current?.getBoundingClientRect();
		if (!body || !home || reduce) {
			bodyRef.current = null;
			setFlight(null);
			return;
		}
		const bottom = window.innerHeight - HEIGHT - EDGE;
		body.stage = "falling";
		body.age = 0;
		body.floor = body.y <= home.top ? Math.min(home.top, bottom) : Math.max(body.y, bottom);
		body.vx = clamp(body.vx, -THROW, THROW);
		body.vy = clamp(body.vy, -THROW, THROW);
		setFlight({ stage: "falling", lean: 0, chute: false, at: 0, gap: 0 });
	}

	function grab(event: ReactPointerEvent): void {
		if (!enabled || event.button !== 0 || !event.isPrimary || releaseRef.current) return;
		const start = { x: event.clientX, y: event.clientY };
		let held = bodyRef.current !== null;
		grabbedRef.current = false;
		if (held) hold(start.x, start.y);

		const onMove = (move: PointerEvent): void => {
			if (!move.isPrimary) return;
			if (!held && Math.hypot(move.clientX - start.x, move.clientY - start.y) < GRIP) return;
			if (!held) hold(move.clientX, move.clientY);
			held = true;
			if (bodyRef.current) bodyRef.current.hand = { x: move.clientX - WIDTH / 2, y: move.clientY - SCALE * 3 };
		};
		const release = (): void => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onEnd);
			window.removeEventListener("pointercancel", onEnd);
			window.removeEventListener("blur", onEnd);
			releaseRef.current = null;
		};
		const onEnd = (): void => {
			release();
			if (held) drop();
			// After the click, if there is one: let go elsewhere and there is none, and a poke from the keyboard must still count.
			window.setTimeout(() => {
				grabbedRef.current = false;
			});
		};
		releaseRef.current = release;
		// On the window: he is drawn elsewhere once he is up, and the hand can leave him behind.
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onEnd);
		window.addEventListener("pointercancel", onEnd);
		window.addEventListener("blur", onEnd);
	}

	function wasGrabbed(): boolean {
		return grabbedRef.current;
	}

	return { flight, x, y, grab, wasGrabbed };
}
