import { useCallback, useRef, useState, type KeyboardEvent, type RefObject } from "react";

type ShelfKeys<E extends HTMLElement> = {
	/** The list, or what holds several of them. */
	ref: RefObject<E | null>;
	/** The card Tab lands on. The others are reached with the arrows. */
	stop: number;
	onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	/** Stable, so it does not draw every card again. */
	onStop: (index: number) => void;
};

/** The card on the row above or below that is nearest to `from`, by where the cards really are. */
function across(links: ReadonlyArray<HTMLElement>, from: number, step: 1 | -1): number {
	const boxes = links.map((link) => link.getBoundingClientRect());
	const here = boxes[from];
	if (!here) return from;
	const middle = here.left + here.width / 2;
	let best = from;
	let bestTop: number | null = null;
	let gap = Number.POSITIVE_INFINITY;
	for (let index = from + step; index >= 0 && index < boxes.length; index += step) {
		const box = boxes[index];
		if (!box || Math.abs(box.top - here.top) < here.height / 2) continue;
		if (bestTop !== null && Math.abs(box.top - bestTop) > here.height / 2) break;
		bestTop ??= box.top;
		const distance = Math.abs(box.left + box.width / 2 - middle);
		if (distance < gap) {
			gap = distance;
			best = index;
		}
	}
	return best;
}

function target(key: string, links: ReadonlyArray<HTMLElement>, from: number): number | null {
	switch (key) {
		case "Home":
			return 0;
		case "End":
			return links.length - 1;
		case "ArrowLeft":
			return from - 1;
		case "ArrowRight":
			return from + 1;
		case "ArrowUp":
			return across(links, from, -1);
		case "ArrowDown":
			return across(links, from, 1);
		default:
			return null;
	}
}

/**
 * Arrow keys on a shelf: one tab stop, then ← → between cards, ↑ ↓ between the rows as they are laid out, Home and End.
 *
 * Trap: only keys pressed on a card's own link (`data-shelf-link`) move. Inside quick edit they belong to its buttons.
 *
 * @example
 * ```tsx
 * const keys = useShelfKeys(items.length);
 * <ul ref={keys.ref} onKeyDown={keys.onKeyDown}>{items.map((item, index) => <Card tabbable={index === keys.stop} onFocus={() => keys.onStop(index)} />)}</ul>
 * ```
 */
export default function useShelfKeys<E extends HTMLElement = HTMLUListElement>(count: number): ShelfKeys<E> {
	// Refs
	const ref = useRef<E>(null);

	// State
	const [stop, setStop] = useState<number>(0);

	// Memoized Functions
	const onStop = useCallback((index: number): void => setStop(index), []);

	// Functions
	function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const links = [...(ref.current?.querySelectorAll<HTMLElement>("[data-shelf-link]") ?? [])];
		const from = links.indexOf(event.target as HTMLElement);
		if (from < 0) return;
		const to = target(event.key, links, from);
		if (to === null) return;
		event.preventDefault();
		const link = links[Math.min(links.length - 1, Math.max(0, to))];
		link?.focus();
		link?.scrollIntoView({ block: "nearest" });
	}

	return { ref, stop: Math.min(stop, Math.max(0, count - 1)), onKeyDown, onStop };
}
