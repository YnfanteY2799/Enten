import { useEffect, useRef, type ReactNode } from "react";

import type { PartProps } from "../shared.ts";

/**
 * Fake progress bar that loops 0–100. Reduced motion stays at 0%. Writes DOM text/width so it does not re-render every tick.
 *
 * @example
 * ```tsx
 * <Percent size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Percent({ size, speed, reduce }: PartProps): ReactNode {
	// Refs
	const textRef = useRef<HTMLSpanElement>(null);
	const barRef = useRef<HTMLSpanElement>(null);

	// Functions
	function cyclePercent(): (() => void) | undefined {
		if (reduce) return;

		const dur = speed * 1000;
		const start = { t: 0 };
		const tickMs = 40;
		const id = setInterval(() => {
			start.t += tickMs;

			const next = Math.min(100, Math.round((start.t / dur) * 100));

			if (textRef.current) textRef.current.textContent = `${next}%`;
			if (barRef.current) barRef.current.style.width = `${next}%`;

			if (next >= 100) start.t = 0;
		}, tickMs);
		return () => clearInterval(id);
	}

	// Effects
	useEffect(cyclePercent, [speed, reduce]);

	return (
		<span className="flex flex-col items-center" style={{ gap: size * 0.14, width: size * 1.4 }}>
			<span ref={textRef} className="font-mono font-medium tabular-nums" style={{ fontSize: size * 0.42, lineHeight: 1 }}>
				0%
			</span>
			<span className="w-full overflow-hidden rounded-full bg-current/15" style={{ height: Math.max(3, size * 0.1) }}>
				<span ref={barRef} className="block h-full rounded-full bg-current" style={{ width: "0%" }} />
			</span>
		</span>
	);
}
