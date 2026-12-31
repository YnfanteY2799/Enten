import { useCallback, useEffect, useRef, type RefObject } from "react";

/** How soon the water is stirred, and calm again: the share of the way in a second. */
const SPEED = 3.5;

/** `stir` is 0 to 1. `pointer`: where, in CSS pixels from the left of the water. */
export type Stir = { stir: number; pointer: number };

/**
 * How much the pointer over a card stirs its water. Ask once a frame, with the seconds since the last one.
 *
 * Trap: it listens on the link or button the water is in. A card in nothing that can be pressed is not stirred.
 *
 * @example
 * ```ts
 * const stirOf = useStir(canvasRef);
 * const { stir, pointer } = stirOf(elapsed);
 * ```
 */
export default function useStir(waterRef: RefObject<HTMLElement | null>): (elapsed: number) => Stir {
	// Refs
	const nowRef = useRef({ stir: 0, pointer: 0, over: false });

	// Effects
	useEffect(() => {
		const water = waterRef.current;
		const card = water?.closest<HTMLElement>("a, button");
		if (!water || !card) return undefined;
		const stir = ({ clientX }: PointerEvent): void => {
			nowRef.current.pointer = clientX - water.getBoundingClientRect().left;
			nowRef.current.over = true;
		};
		const calm = (): void => {
			nowRef.current.over = false;
		};
		card.addEventListener("pointermove", stir);
		card.addEventListener("pointerleave", calm);
		return (): void => {
			card.removeEventListener("pointermove", stir);
			card.removeEventListener("pointerleave", calm);
		};
	}, [waterRef]);

	// Functions
	return useCallback((elapsed) => {
		const now = nowRef.current;
		now.stir += ((now.over ? 1 : 0) - now.stir) * Math.min(1, elapsed * SPEED);
		return now;
	}, []);
}
