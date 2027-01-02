import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { isResting } from "@/utils/functions/rest.ts";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { GLIDE, GLIDING, setGliding } from "../utils/motion.ts";

type GlideHeightProps = {
	/** What is new in it shows at once, and only getting shorter glides: for rows that stream in, which would be cut off on their way. */
	free?: boolean;
	className?: string;
	children: ReactNode;
};

/** What to do when a block that is watched has another size. */
const followers = new Map<Element, () => void>();
let observer: ResizeObserver | null = null;

function depthOf(node: Element): number {
	let depth = 0;
	for (let up = node.parentElement; up; up = up.parentElement) depth += 1;
	return depth;
}

/**
 * One observer for all of them, so that within a frame the innermost goes first. It takes the change on itself, and the ones around it
 * then find nothing that jumped.
 */
function watch(node: Element, follow: () => void): () => void {
	observer ??= new ResizeObserver((entries) => {
		const changed = entries.map(({ target }) => ({ target, depth: depthOf(target) })).sort((a, b) => b.depth - a.depth);
		for (const { target } of changed) followers.get(target)?.();
	});
	followers.set(node, follow);
	observer.observe(node);
	return (): void => {
		followers.delete(node);
		observer?.unobserve(node);
	};
}

/**
 * A block that is already there and glides to its new height when what is in it changes: a list that arrived, another sentence, a page
 * with fewer rows. What lies below moves along. For what opens and closes, use `Fold`.
 *
 * How: the box is as tall as its content plus a rest that runs out. The content is never scaled, and at rest the box cuts nothing.
 * Why it keeps a least height: content that gets shorter would first be laid out short, and a page scrolled to its end would lose its
 * place before the glide begins.
 * Trap: what moves by itself inside (a `Fold`, a row that opens, another one of these) is followed as it is, or two curves would pull at
 * one edge. Those say so with `setGliding`.
 * Trap: a window that gets narrower is followed at once too, or the edge would lag behind it. A line that breaks, or a layout that turns
 * over, changes more than the width did, and glides.
 *
 * @example
 * ```tsx
 * <GlideHeight>{items === null ? <Loading /> : <List items={items} />}</GlideHeight>
 * ```
 */
export default function GlideHeight({ free = false, className, children }: GlideHeightProps): ReactNode {
	// Refs
	const boxRef = useRef<HTMLDivElement>(null);
	const innerRef = useRef<HTMLDivElement>(null);
	const freeRef = useRef<boolean>(free);

	// Hooks
	const reduced = Boolean(useReducedMotion());

	// Effects
	useLayoutEffect(() => {
		freeRef.current = free;
	}, [free]);

	useLayoutEffect(() => {
		const box = boxRef.current;
		const inner = innerRef.current;
		if (!box || !inner || reduced) return;
		let tall = inner.offsetHeight;
		let wide = inner.offsetWidth;
		/** How much taller than its content the box still is. Below zero: shorter. */
		let rest = 0;
		let run: AnimationPlaybackControls | null = null;
		let frame = 0;

		function place(next: number): void {
			if (!box) return;
			rest = next;
			box.style.height = next === 0 ? "" : `${String(Math.max(0, tall + next))}px`;
			box.style.minHeight = next === 0 ? `${String(tall)}px` : "";
			box.style.overflow = next === 0 ? "" : "clip";
		}

		function settle(): void {
			cancelAnimationFrame(frame);
			run?.stop();
			run = null;
			setGliding(box, false);
			place(0);
		}

		function follow(): void {
			if (!inner) return;
			const grown = inner.offsetHeight - tall;
			const wider = Math.abs(inner.offsetWidth - wide);
			tall += grown;
			wide = inner.offsetWidth;
			if (Math.abs(grown) <= wider + 2 || isResting() || inner.querySelector(`[${GLIDING}]`) !== null) {
				place(rest);
				return;
			}
			const from = freeRef.current ? Math.max(0, rest - grown) : rest - grown;
			settle();
			if (from === 0) return;
			place(from);
			setGliding(box, true);
			// From the next frame on: the one that draws what is new can be a slow one, and would use up the glide.
			frame = requestAnimationFrame(() => {
				run = animate(rest, 0, { ...GLIDE, onUpdate: place, onComplete: settle });
			});
		}

		place(0);
		const unwatch = watch(inner, follow);
		return (): void => {
			unwatch();
			settle();
			box.style.minHeight = "";
		};
	}, [reduced]);

	return (
		<div ref={boxRef} className={cn("[overflow-clip-margin:12px]", className)}>
			{/* A flow root, so the margins of what is inside count as its height. */}
			<div ref={innerRef} className="flow-root">
				{children}
			</div>
		</div>
	);
}
