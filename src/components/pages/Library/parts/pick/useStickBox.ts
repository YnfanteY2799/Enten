import { AT_REST, heldHand, makeBox, moveBox, SCENE, shakingHand, type FallingStick, type Hand, type StickBox } from "../../utils/sticks.ts";
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { animate, useAnimationFrame, useReducedMotion } from "motion/react";
import { burst, puff } from "./puff.ts";

/** `ready`: nobody touched it. `out`: a stick is on its way. `told`: it says which one. */
export type PickPhase = "ready" | "shaking" | "held" | "out" | "told";

type UseStickBox = {
	phase: PickPhase;
	/** The stick that came out, once it is told. */
	taken: number | null;
	sceneRef: RefObject<HTMLDivElement | null>;
	/** The box and its shadow, which sink when a stick is out. */
	sinkRef: RefObject<HTMLDivElement | null>;
	urnRef: RefObject<HTMLFieldSetElement | null>;
	shadeRef: RefObject<HTMLDivElement | null>;
	/** The stick outside the box. */
	freeRef: RefObject<HTMLSpanElement | null>;
	shake: () => void;
	pull: (index: number) => void;
	grab: (event: PointerEvent<HTMLElement>) => void;
	drag: (event: PointerEvent<HTMLElement>) => void;
	letGo: () => void;
};

type UseStickBoxOptions = {
	count: number;
	scale: number;
	/** A stick is told: this one. */
	onTold: (index: number) => void;
};

type Grip = { startX: number; startY: number; fromX: number; fromY: number; x: number; y: number };

/** Where the stick stands up before it opens. */
export const SLIP_AT = { x: 170, y: 270 } as const;

const TURN = Math.PI * 2;

function rodAt(x: number, y: number, length: number, angle: number, wide = 1, tall = 1): string {
	return `translate(${x}px, ${y - length / 2}px) rotate(${angle}rad) scale(${wide}, ${tall})`;
}

function sticksOf(urn: HTMLElement): Array<HTMLElement> {
	return [...urn.querySelectorAll<HTMLElement>("[data-stick]")];
}

/** Draws the box as it is now. `lift`: how much each stick stands up under the pointer. `drop`: how far it still has to fall in. */
function draw(
	box: StickBox,
	{ urn, shade, free, lift, drop }: { urn: HTMLElement; shade: HTMLElement; free: HTMLElement; lift: ReadonlyArray<number>; drop: (index: number) => number },
): void {
	urn.style.transform = `translate(${box.x}px, ${box.y}px) rotate(${box.tilt}rad)`;
	const high = Math.max(0, SCENE.home.y - box.y);
	shade.style.transform = `translate(${box.x + box.tilt * 60}px, ${SCENE.floor}px) scale(${1 - Math.min(0.4, high / 400)}, 1)`;
	shade.style.opacity = String(0.5 - Math.min(0.32, high / 500));
	for (const [index, element] of sticksOf(urn).entries()) {
		const stick = box.sticks[index];
		if (!stick) continue;
		element.style.transform = `translate(${stick.off}px, ${-20 - stick.out - (lift[index] ?? 0) + drop(index)}px) rotate(${stick.lean + stick.shiver}rad)`;
	}
	if (box.falling) free.style.transform = rodAt(box.falling.x, box.falling.y, box.falling.length, box.falling.angle);
}

/**
 * The box of sticks of *Pick for me*: moves the simulation (`sticks.ts`) and draws it into the elements it is given. Three ways to a stick:
 * `shake` does it for you, `grab` lets you, and `pull` takes one out.
 *
 * Trap: it draws past React, 60 times a second. React only hears of the phases.
 *
 * Trap: under reduced motion nothing moves and there is no loop: a stick is told at once.
 *
 * @example
 * ```tsx
 * const { phase, taken, urnRef, shake, pull } = useStickBox({ count: sticks.length, scale, onTold });
 * ```
 */
export default function useStickBox({ count, scale, onTold }: UseStickBoxOptions): UseStickBox {
	// Refs
	const sceneRef = useRef<HTMLDivElement>(null);
	const sinkRef = useRef<HTMLDivElement>(null);
	const urnRef = useRef<HTMLFieldSetElement>(null);
	const shadeRef = useRef<HTMLDivElement>(null);
	const freeRef = useRef<HTMLSpanElement>(null);
	const boxRef = useRef<StickBox | null>(null);
	const gripRef = useRef<Grip | null>(null);
	/** Seconds the box has been shaken for you. */
	const shakenRef = useRef<number>(0);
	const ageRef = useRef<number>(0);
	const liftRef = useRef<Array<number>>([]);
	/** The loop is over: what is left is one movement of the stick. */
	const doneRef = useRef<boolean>(false);

	// State
	const [phase, setPhase] = useState<PickPhase>("ready");
	const [taken, setTaken] = useState<number | null>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Functions
	function boxNow(): StickBox {
		boxRef.current ??= makeBox(count);
		return boxRef.current;
	}

	/** The sticks fall into the box one after the other, and spring a little. */
	function drop(index: number): number {
		if (reduce) return 0;
		const along = Math.min(1, Math.max(0, (ageRef.current - 0.05 - index * 0.022) / 0.42)) - 1;
		return -(2.2 * along ** 3 + 1.2 * along ** 2) * 230;
	}

	function paint(): void {
		const [urn, shade, free] = [urnRef.current, shadeRef.current, freeRef.current];
		if (urn && shade && free) draw(boxNow(), { urn, shade, free, lift: liftRef.current, drop });
	}

	/** Out of the box and into a rod of its own. */
	function free(index: number, length: number): HTMLElement | null {
		const element = freeRef.current;
		const inside = urnRef.current && sticksOf(urnRef.current)[index];
		if (!element || !inside) return null;
		inside.style.visibility = "hidden";
		element.style.height = `${length}px`;
		element.style.visibility = "visible";
		element.dataset.number = String(index);
		const [number] = element.children;
		if (number) number.textContent = inside.textContent;
		return element;
	}

	/** It stands up in the middle, turns around itself, and opens as the slip. */
	async function tell(index: number, rod: Pick<FallingStick, "x" | "y" | "angle" | "length">): Promise<void> {
		const element = freeRef.current;
		if (element && sinkRef.current) {
			const { x, y, angle, length } = rod;
			const upright = Math.round(angle / TURN) * TURN;
			void animate(sinkRef.current, { opacity: 0, transform: ["translate(0px, 0px)", "translate(-90px, 30px)"] }, { duration: 0.42, ease: "easeIn" });
			const way = [
				rodAt(x, y, length, angle),
				rodAt(x + (SLIP_AT.x - x) * 0.35, Math.min(y, SLIP_AT.y) - 70, length, angle + (upright - angle) * 0.55),
				rodAt(SLIP_AT.x, SLIP_AT.y, length, upright, 1.25, 1.25),
			];
			await animate(element, { transform: way }, { duration: Math.abs(angle - upright) > 0.4 ? 0.64 : 0.42, times: [0, 0.45, 1], ease: ["easeIn", "easeOut"] });
			const spin = [1, 0, -1, 0, 1, 0].map((side, step) => rodAt(SLIP_AT.x, SLIP_AT.y, length, upright, 1.25 * side, 1.25 + step * 0.03));
			await animate(element, { transform: spin }, { duration: 0.43, ease: "easeIn" });
			element.style.visibility = "hidden";
		}
		// Closed on the way: nobody is there to be told.
		if (!sceneRef.current) return;
		burst(sceneRef.current, SLIP_AT.x);
		setTaken(index);
		setPhase("told");
		onTold(index);
	}

	function finish(index: number): void {
		doneRef.current = true;
		setTaken(index);
		setPhase("told");
		onTold(index);
	}

	function shake(): void {
		const box = boxNow();
		if (doneRef.current || box.falling || phase === "shaking") return;
		if (box.chosen < 0) box.chosen = Math.floor(Math.random() * count);
		if (reduce) finish(box.chosen);
		else {
			shakenRef.current = 0;
			setPhase("shaking");
		}
	}

	/** Taken by hand: it sticks a little, comes free with a jerk, and the others fall back. */
	async function pull(index: number): Promise<void> {
		const box = boxNow();
		const stick = box.sticks[index];
		const urn = urnRef.current;
		if (!stick || !urn || doneRef.current || box.falling || phase === "shaking") return;
		if (reduce) {
			finish(index);
			return;
		}
		doneRef.current = true;
		setPhase("out");
		const at = (up: number, lean: number): string => `translate(${stick.off}px, ${-20 - up}px) rotate(${lean}rad)`;
		const elements = sticksOf(urn);
		for (const [other, element] of elements.entries()) {
			const beside = box.sticks[other];
			if (!beside || other === index) continue;
			const near = 1 / (1 + Math.abs(other - index));
			const stand = (up: number, more = 0): string => `translate(${beside.off}px, ${-20 - up}px) rotate(${beside.lean + more}rad)`;
			void animate(
				element,
				{ transform: [stand(0), stand(46 * near, 0.05 * near), stand(0), stand(6), stand(0)] },
				{ duration: 0.62, times: [0, 0.55, 0.86, 0.93, 1] },
			);
		}
		const element = elements[index];
		if (element)
			await animate(
				element,
				{ transform: [at(26, stick.lean), at(58, stick.lean - 0.02), at(64, stick.lean + 0.03), at(72, stick.lean - 0.02), at(262, 0)] },
				{ duration: 0.56, times: [0, 0.22, 0.32, 0.46, 1] },
			);
		const rod = { x: box.x + stick.off, y: box.y - 282 - stick.length / 2, angle: 0, length: stick.length };
		const loose = free(index, stick.length);
		if (loose) loose.style.transform = rodAt(rod.x, rod.y, rod.length, 0);
		await tell(index, rod);
	}

	function grab(event: PointerEvent<HTMLElement>): void {
		const box = boxNow();
		if (reduce || doneRef.current || box.falling || phase === "shaking" || (event.target as HTMLElement).closest("[data-stick]")) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		gripRef.current = { startX: event.clientX, startY: event.clientY, fromX: box.x, fromY: box.y, x: box.x, y: box.y };
		if (box.chosen < 0) box.chosen = Math.floor(Math.random() * count);
		setPhase("held");
	}

	function drag(event: PointerEvent<HTMLElement>): void {
		const grip = gripRef.current;
		if (!grip) return;
		grip.x = grip.fromX + (event.clientX - grip.startX) / scale;
		grip.y = grip.fromY + (event.clientY - grip.startY) / scale;
	}

	function letGo(): void {
		if (gripRef.current === null) return;
		gripRef.current = null;
		setPhase((now) => (now === "held" ? "ready" : now));
	}

	function handNow(box: StickBox, seconds: number): Hand {
		if (gripRef.current) return heldHand(box, gripRef.current.x, gripRef.current.y);
		if (phase !== "shaking" || box.falling) return AT_REST;
		shakenRef.current += seconds;
		return shakingHand(shakenRef.current);
	}

	// Dependant Hooks
	useAnimationFrame((_, delta) => {
		if (reduce || doneRef.current) return;
		const box = boxNow();
		const seconds = Math.min(0.034, delta / 1000);
		if (seconds <= 0) return;
		ageRef.current += seconds;
		const idle = gripRef.current === null && phase !== "shaking";
		const wasIn = box.falling === null;
		if (urnRef.current)
			liftRef.current = sticksOf(urnRef.current).map((element, index) => {
				const now = liftRef.current[index] ?? 0;
				return now + ((idle && element.matches(":hover, :focus-visible") ? 26 : 0) - now) * Math.min(1, seconds * 16);
			});
		moveBox(box, seconds, handNow(box, seconds));
		for (const { x, force } of box.hits.splice(0)) if (sceneRef.current) puff(sceneRef.current, x, force);
		const { falling } = box;
		if (falling && wasIn) {
			gripRef.current = null;
			free(falling.index, falling.length);
			setPhase("out");
		}
		paint();
		if (falling && (falling.still > 0.16 || falling.landed > 1.05)) {
			doneRef.current = true;
			void tell(falling.index, falling);
		}
	});

	// Effects
	useLayoutEffect(paint);

	return { phase, taken, sceneRef, sinkRef, urnRef, shadeRef, freeRef, shake, pull: (index) => void pull(index), grab, drag, letGo };
}
