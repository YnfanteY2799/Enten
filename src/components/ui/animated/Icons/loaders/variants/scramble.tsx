import { useEffect, useRef, type ReactNode } from "react";

import type { PartProps } from "../shared";

const SCRAMBLE_TARGET = "LOADING";
const SCRAMBLE_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<>/*#@";

/**
 * Decrypts `LOADING` glyph by glyph. Reduced motion writes the target once and stops.
 *
 * @example
 * ```tsx
 * <Scramble size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Scramble({ size, speed, reduce }: PartProps): ReactNode {
	// Refs
	const spanRef = useRef<HTMLSpanElement>(null);

	// Functions
	/** Reveal one more letter per tick; leftover slots stay random glyphs. */
	function cycleScramble(): (() => void) | undefined {
		if (reduce) {
			if (spanRef.current) spanRef.current.textContent = SCRAMBLE_TARGET;
			return;
		}

		let tick = 0;
		const total = SCRAMBLE_TARGET.length + 4;

		const id = setInterval(
			() => {
				const reveal = tick % total;
				let s = "";
				for (let i = 0; i < SCRAMBLE_TARGET.length; i++) {
					s += i < reveal ? SCRAMBLE_TARGET[i] : SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
				}

				if (spanRef.current) spanRef.current.textContent = s;
				tick++;
			},
			(speed / SCRAMBLE_TARGET.length) * 1000 * 0.55,
		);

		return () => clearInterval(id);
	}

	// Effects
	useEffect(cycleScramble, [speed, reduce]);

	return (
		<span ref={spanRef} className="font-mono font-medium tracking-[0.2em] tabular-nums" style={{ fontSize: size * 0.42 }}>
			{SCRAMBLE_TARGET}
		</span>
	);
}
