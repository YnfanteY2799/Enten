import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";

/**
 * Glides from the height of what was in it to the height of what is, each time `token` changes. What lies below moves along, and does not jump.
 *
 * Why not `layout`: it would stretch what is inside. Trap: nothing else changes the height slowly, so a window that gets narrower does not lag.
 *
 * @example
 * ```tsx
 * <SmoothHeight token={page}>{rows}</SmoothHeight>
 * ```
 */
export default function SmoothHeight({ token, children }: { token: string; children: ReactNode }): ReactNode {
	// Refs
	const boxRef = useRef<HTMLDivElement>(null);
	/** How tall it was when it was last drawn, also half way through. */
	const tallRef = useRef<number | null>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: the token says that there is something else in it.
	useLayoutEffect(() => {
		const box = boxRef.current;
		const from = tallRef.current;
		if (!box || from === null || reduce) return undefined;
		const rest = (): void => {
			box.style.height = "";
			box.style.overflow = "";
		};
		rest();
		const to = box.offsetHeight;
		if (Math.abs(to - from) < 1) return undefined;
		box.style.height = `${String(from)}px`;
		box.style.overflow = "clip";
		const run = animate(from, to, {
			duration: 0.46,
			ease: MOTION_EASE_SMOOTH,
			onUpdate: (now) => {
				box.style.height = `${String(now)}px`;
			},
			onComplete: rest,
		});
		return (): void => run.stop();
	}, [token, reduce]);

	useEffect(() => {
		const box = boxRef.current;
		if (!box) return undefined;
		const observer = new ResizeObserver(() => {
			tallRef.current = box.offsetHeight;
		});
		observer.observe(box);
		return (): void => observer.disconnect();
	}, []);

	return (
		<div ref={boxRef} className="relative [overflow-clip-margin:12px]">
			{children}
		</div>
	);
}
