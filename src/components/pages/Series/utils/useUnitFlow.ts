import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { animate, useReducedMotion } from "motion/react";

type Place = { x: number; y: number };

/** The first ones come in one after the other; the rest of them are under the window anyway. */
const STAGGERED = 16;
/** A row is as wide as the page. What the eye follows is its number and picture, so its place is measured there. */
const EYE = { x: 100, y: 60 };

/** Where it is drawn now, also half way through a move. */
function shift(element: HTMLElement): Place {
	const { transform } = getComputedStyle(element);
	if (transform === "none") return { x: 0, y: 0 };
	const { m41, m42 } = new DOMMatrixReadOnly(transform);
	return { x: m41, y: m42 };
}

/** Its place in the box, without the moves that are going on. */
function placeOf(element: HTMLElement, box: HTMLElement): Place {
	let x = Math.min(element.offsetWidth / 2, EYE.x);
	let y = Math.min(element.offsetHeight / 2, EYE.y);
	for (let at: Element | null = element; at instanceof HTMLElement && at !== box; at = at.offsetParent) {
		x += at.offsetLeft;
		y += at.offsetTop;
	}
	return { x, y };
}

/**
 * Episodes and chapters glide from where they were to where they are: when the view, the order or the filter changes, and when their grid gets
 * another number of columns. One that was not there comes in from just below. Each has its id in `data-unit`.
 *
 * Why not `layout`: it would stretch what is inside, a card and a small tile have other shapes, and with `layoutId` a hundred of them are measured
 * with every draw. Trap: the list that leaves is still there for a moment, so only the one in `[data-stage="{stage}"]` is looked at.
 *
 * @example
 * ```tsx
 * useUnitFlow(boxRef, stage, `${view} ${ids}`);
 * <div ref={boxRef}><div data-stage={stage}><ul><li data-unit={12} /></ul></div></div>
 * ```
 */
export default function useUnitFlow(boxRef: RefObject<HTMLElement | null>, stage: string, token: string): void {
	// Refs
	const placesRef = useRef<ReadonlyMap<string, Place>>(new Map());
	const columnsRef = useRef<number>(0);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: the token says that others are in it, or in another order.
	useLayoutEffect(() => {
		const box = boxRef.current;
		if (!box) return undefined;

		function live(): ReadonlyArray<HTMLElement> {
			return [...(boxRef.current?.querySelectorAll<HTMLElement>(`[data-stage="${stage}"] [data-unit]`) ?? [])];
		}

		function columnsOf(first: HTMLElement | undefined): number {
			return first?.parentElement ? getComputedStyle(first.parentElement).gridTemplateColumns.split(" ").length : 0;
		}

		function flow(units: ReadonlyArray<HTMLElement>, host: HTMLElement): void {
			const before = placesRef.current;
			const places = new Map(units.map((unit) => [unit.dataset.unit ?? "", placeOf(unit, host)]));
			placesRef.current = places;
			if (reduce) return;
			const { top } = host.getBoundingClientRect();
			const tall = window.innerHeight;
			const inSight = ({ y }: Place): boolean => top + y > -EYE.y && top + y < tall + EYE.y;
			units.forEach((unit, index) => {
				const to = places.get(unit.dataset.unit ?? "");
				const from = before.get(unit.dataset.unit ?? "");
				if (!to) return;
				if (!from) {
					unit.style.opacity = "0";
					const delay = Math.min(index, STAGGERED) * 0.018;
					animate(unit, { opacity: [0, 1], y: [12, 0] }, { duration: 0.36, ease: MOTION_EASE_SMOOTH, delay });
					return;
				}
				if ((from.x === to.x && from.y === to.y) || (!inSight(from) && !inSight(to))) return;
				const { x, y } = shift(unit);
				// From far away it would only be a blur.
				const down = Math.max(-tall / 2, Math.min(tall / 2, from.y - to.y + y));
				animate(unit, { x: [from.x - to.x + x, 0], y: [down, 0] }, { duration: 0.46, ease: MOTION_EASE_SMOOTH });
			});
		}

		const now = live();
		columnsRef.current = columnsOf(now[0]);
		flow(now, box);

		const observer = new ResizeObserver(() => {
			const units = live();
			const columns = columnsOf(units[0]);
			if (columns !== columnsRef.current) flow(units, box);
			else placesRef.current = new Map(units.map((unit) => [unit.dataset.unit ?? "", placeOf(unit, box)]));
			columnsRef.current = columns;
		});
		observer.observe(box);
		return (): void => observer.disconnect();
	}, [boxRef, stage, token, reduce]);
}
