import { useEffect, useRef } from "react";

import type { RefObject } from "react";
import type { Lure } from "./koiSim.ts";

/**
 * Where the cursor is over the hero, in card pixels, or `null` when it is elsewhere. The koi read it on every step.
 *
 * Why a ref: the cursor moves as often as the koi do, and neither should re-render React.
 * Trap: it listens on the whole card and not on the scene, because the scene ignores the pointer and sits under the text.
 * Touch is left out: a finger is on the card to scroll it, and it has no resting place to be curious about.
 *
 * @example
 * ```ts
 * const lure = useInkLure(hostRef);
 * ```
 */
export default function useInkLure(hostRef: RefObject<HTMLElement | null>): RefObject<Lure | null> {
	// Refs
	const lureRef = useRef<Lure | null>(null);

	// Effects
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const move = (event: PointerEvent): void => {
			if (event.pointerType === "touch") return;
			const box = host.getBoundingClientRect();
			lureRef.current = { x: event.clientX - box.left, y: event.clientY - box.top };
		};
		const leave = (): void => {
			lureRef.current = null;
		};
		host.addEventListener("pointermove", move, { passive: true });
		host.addEventListener("pointerleave", leave);
		return (): void => {
			host.removeEventListener("pointermove", move);
			host.removeEventListener("pointerleave", leave);
		};
	}, [hostRef]);

	return lureRef;
}
