import { animate, AnimatePresence, m, useMotionValue, useReducedMotion } from "motion/react";
import { STAGE_SPRING, VIEW_FADE } from "../utils/shareMotion.ts";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

type ShareStageProps = {
	/** Names what is shown. A new name fades the old content out, then the new one in. */
	view: string;
	children: ReactNode;
};

/** The room left for the stage inside the nearest ancestor with a `max-height`: that limit without everything else in it. */
function roomFor(stage: HTMLElement): number {
	for (let box = stage.parentElement; box; box = box.parentElement) {
		const limit = parseFloat(getComputedStyle(box).maxHeight);
		if (Number.isFinite(limit)) return limit - (box.offsetHeight - stage.offsetHeight);
	}
	return Number.POSITIVE_INFINITY;
}

/**
 * The scrolling middle of the Share dialog. It takes its content's height without a jump, up to what the dialog has room for.
 *
 * Why the limit is worked out: gliding to the height of a list that does not fit reaches the visible end at once, and on the way back
 * nothing moves until it is nearly over.
 * Trap: it measures with `offsetHeight`. `getBoundingClientRect` includes the panel's scale while it lifts, and gives a few percent less.
 *
 * @example
 * ```tsx
 * <ShareStage view={tab}>{tab === "export" ? <ShareExportPanel … /> : <ShareImportPanel … />}</ShareStage>
 * ```
 */
export default function ShareStage({ view, children }: ShareStageProps): ReactNode {
	// Refs
	const stageRef = useRef<HTMLDivElement>(null);
	const innerRef = useRef<HTMLDivElement>(null);

	// State — a scrollbar only when the content cannot fit, so none flashes by while it grows.
	const [scrolls, setScrolls] = useState<boolean>(false);

	// Hooks
	const reduced = Boolean(useReducedMotion());
	const height = useMotionValue<number | "auto">("auto");

	// Effects
	useLayoutEffect(() => {
		const stage = stageRef.current;
		const inner = innerRef.current;
		if (!stage || !inner) return;
		let target: number | null = null;
		let run: { stop: () => void } | null = null;

		function follow(): void {
			if (!stage || !inner) return;
			const room = roomFor(stage);
			const next = Math.max(0, Math.min(inner.offsetHeight, room));
			setScrolls(inner.offsetHeight > room + 1);
			// Whole pixels: a panel in motion rounds one up or down, which is not a new height.
			if (target !== null && Math.abs(next - target) <= 1) return;
			run?.stop();
			run = null;
			if (target === null || reduced) height.jump(next);
			else run = animate(height, next, STAGE_SPRING);
			target = next;
		}

		follow();
		const observer = new ResizeObserver(follow);
		observer.observe(inner);
		// It shrinks when something else in a full dialog grows, like an error line.
		observer.observe(stage);
		window.addEventListener("resize", follow);
		return (): void => {
			run?.stop();
			observer.disconnect();
			window.removeEventListener("resize", follow);
		};
	}, [height, reduced]);

	return (
		<m.div
			ref={stageRef}
			style={{ height }}
			className={cn(
				"-mx-3 min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] overscroll-contain",
				scrolls ? "overflow-y-auto" : "overflow-y-clip",
			)}
		>
			<div ref={innerRef} className="flow-root">
				<AnimatePresence
					mode="wait"
					onExitComplete={(): void => {
						if (stageRef.current) stageRef.current.scrollTop = 0;
					}}
				>
					<m.div key={view} variants={VIEW_FADE} initial="hidden" animate="shown" exit="gone">
						{children}
					</m.div>
				</AnimatePresence>
			</div>
		</m.div>
	);
}
