import { useEffect, useRef, type ReactNode } from "react";

import type { PartProps } from "../shared.ts";

/** Frame-set keys for the shared ascii chunk (maps 1:1 to ascii-* `LoaderVariant`s). */
export type AsciiKind = "ascii" | "ascii-line" | "ascii-braille" | "ascii-blocks" | "ascii-bounce";

const ASCII_SETS: Record<AsciiKind, Array<string>> = {
	ascii: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"],
	"ascii-line": ["|", "/", "-", "\\"],
	"ascii-braille": ["⣾", "⣽", "⣻", "⢿", "⡿", "⣟", "⣯", "⣷"],
	"ascii-blocks": ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█", "▇", "▆", "▅", "▄", "▃", "▂"],
	"ascii-bounce": ["⠁", "⠂", "⠄", "⡀", "⢀", "⠠", "⠐", "⠈"],
};

export type AsciiProps = PartProps & { kind: AsciiKind };

/**
 * Glyph-frame spinner — one module covers all ascii-* variants via `kind`.
 * Reduced motion keeps the first glyph still.
 *
 * @example
 * ```tsx
 * <Ascii kind="ascii-braille" size={16} speed={0.8} reduce={false} />
 * ```
 */
export default function Ascii({ kind, size, speed, reduce }: AsciiProps): ReactNode {
	// Refs
	const spanRef = useRef<HTMLSpanElement>(null);

	// Constants
	const frames = ASCII_SETS[kind];

	// Functions
	function cycleGlyphs(): (() => void) | undefined {
		if (reduce) return;

		const step = (speed / frames.length) * 1000;
		let f = 0;
		const id = setInterval(() => {
			f = (f + 1) % frames.length;
			if (spanRef.current) spanRef.current.textContent = frames[f]!;
		}, step);
		return () => clearInterval(id);
	}

	// Effects
	useEffect(cycleGlyphs, [frames, speed, reduce]);

	return (
		<span ref={spanRef} className="font-mono leading-none tabular-nums" style={{ fontSize: size, lineHeight: 1 }}>
			{frames[0]}
		</span>
	);
}
