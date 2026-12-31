import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { animate, type AnimationPlaybackControls } from "motion/react";
import { useEffect, useRef, type RefObject } from "react";

/** Room over the column for the bar of the page, and under it, in CSS pixels. */
const ABOVE = 76;
const BELOW = 24;
/** The column opens in less than this. Until then the page gets narrower and longer, and the browser scrolls it to keep the place. */
const OPENING_MS = 700;

const LET_GO = ["wheel", "pointerdown", "touchmove", "keydown"] as const;

type TallColumn = {
	/** Brings one of its cards in sight without moving the page. Returns where the top of the card is then. */
	lift: (card: HTMLElement, still: boolean) => number;
};

/** `held` is how far down its cell the column was left. The sizes are those of the window, the column and what is beside it when it was last placed. */
type Placed = { down: boolean; held: number; view: number; height: number; beside: number; scrolled: number };

/** Whether a card whose top is there can be read without scrolling to it. */
export const inSight = (top: number): boolean => top >= 0 && top <= window.innerHeight * 0.7;

const clamp = (value: number, least: number, most: number): number => Math.max(least, Math.min(value, most));

function follow(page: HTMLElement, spacer: HTMLElement, column: HTMLElement): TallColumn & { stop: () => void } {
	const cell = spacer.parentElement ?? column;
	const beside = cell.previousElementSibling as HTMLElement | null;
	const now: Placed = {
		down: true,
		held: 0,
		view: page.clientHeight,
		height: column.offsetHeight,
		beside: beside?.offsetHeight ?? 0,
		scrolled: page.scrollTop,
	};
	let glide: AnimationPlaybackControls | null = null;
	let heldUntil = 0;

	/** Where its top is when its end is in sight. */
	const end = (): number => Math.min(ABOVE, now.view - now.height - BELOW);

	/** Where its top is in the window. Worked out and not measured: after a change of size the browser has already moved it. */
	function where(): number {
		const { top } = cell.getBoundingClientRect();
		// As it was: by now the cell may have another height too.
		const room = Math.max(now.beside - now.height, now.held);
		const natural = top + now.held;
		const stuck = now.down ? Math.max(natural, end()) : Math.min(natural, ABOVE);
		return clamp(stuck, top, top + Math.max(0, room));
	}

	/** Leaves it at that height of the window; from there on it moves with the page until one of its ends is in sight. */
	function put(y: number): void {
		const short = end() === ABOVE;
		now.held = short ? 0 : Math.max(0, y - cell.getBoundingClientRect().top);
		if (short) now.down = true;
		spacer.style.height = `${String(now.held)}px`;
		column.style.top = now.down ? `${String(end())}px` : "auto";
		column.style.bottom = now.down ? "auto" : `${String(now.view - now.height - ABOVE)}px`;
	}

	function onScroll(): void {
		const down = page.scrollTop > now.scrolled;
		const by = page.scrollTop - now.scrolled;
		now.scrolled = page.scrollTop;
		if (by === 0 || end() === ABOVE) return;
		if (performance.now() < heldUntil) {
			put(clamp(where() + by, end(), ABOVE));
			return;
		}
		if (down === now.down) return;
		const y = where();
		const stood = y === (down ? ABOVE : end());
		now.down = down;
		// It stood still for the first step of the way back.
		put(stood ? clamp(y - by, end(), ABOVE) : y);
	}

	function onSize(): void {
		const y = where();
		const long = beside?.offsetHeight ?? 0;
		const less = long < now.beside;
		now.view = page.clientHeight;
		now.height = column.offsetHeight;
		now.beside = long;
		// Shorter now: its end does not stay over the end of the window.
		const next = Math.max(y, end());
		// The page beside it got shorter: the column does not keep it long with nothing in it. When the column itself grows it may.
		put(less ? Math.min(next, cell.getBoundingClientRect().top + Math.max(0, long - now.height)) : next);
	}

	function lift(card: HTMLElement, still: boolean): number {
		onSize();
		const from = column.getBoundingClientRect().top;
		const box = card.getBoundingClientRect();
		const y = where();
		const top = y + box.top - from;
		const over = Math.max(0, top + box.height - (now.view - BELOW));
		heldUntil = 0;
		// The end of the card, but never at the cost of its title.
		const next = Math.min(ABOVE, y + (top < ABOVE ? ABOVE - top : -Math.min(over, top - ABOVE)));
		const then = top + Math.max(next, end()) - y;
		if (inSight(then)) heldUntil = performance.now() + OPENING_MS;
		if (Math.abs(next - y) < 1) return top;
		put(Math.max(next, end()));
		const shift = from - where();
		glide?.stop();
		if (still) column.style.transform = "none";
		else glide = animate(column, { y: [shift, 0] }, { duration: 0.42, ease: MOTION_EASE_SMOOTH });
		return top - y + where();
	}

	/** Whoever scrolls takes the column along at once. */
	function letGo(): void {
		heldUntil = 0;
	}

	/** The browser scrolls the page for what gets the focus, and the column may stay where it is. */
	function onFocus({ target }: FocusEvent): void {
		// Not for a press: what is under the pointer would go away before it is let go.
		if (target instanceof HTMLElement && target.matches(":focus-visible")) requestAnimationFrame(() => lift(target, true));
	}

	const sizes = new ResizeObserver(onSize);
	for (const one of [page, column, beside]) if (one) sizes.observe(one);
	page.addEventListener("scroll", onScroll, { passive: true });
	for (const kind of LET_GO) page.addEventListener(kind, letGo, { passive: true });
	column.addEventListener("focusin", onFocus);
	put(where());

	return {
		lift,
		stop: () => {
			glide?.stop();
			sizes.disconnect();
			page.removeEventListener("scroll", onScroll);
			for (const kind of LET_GO) page.removeEventListener(kind, letGo);
			column.removeEventListener("focusin", onFocus);
			spacer.style.height = "";
			for (const name of ["top", "bottom", "transform"]) column.style.removeProperty(name);
		},
	};
}

/**
 * A sticky column that may be taller than the window. It has no scroll of its own: it moves with the page, down until its end is in sight and
 * up until its top is, so the wheel does the same wherever the pointer is.
 *
 * Why the spacer: the browser keeps the column in place by itself. Only when the page turns around is anything written, so it never runs behind
 * the scroll.
 *
 * Trap: `spacerRef` and `columnRef` are the children of a cell that is as high as its row, next to what the page is about.
 *
 * @example
 * ```tsx
 * const tallRef = useTallColumn(spacerRef, columnRef, wide);
 * <div className="self-stretch"><div ref={spacerRef} /><div ref={columnRef} className="sticky">…</div></div>
 * ```
 */
export default function useTallColumn(
	spacerRef: RefObject<HTMLElement | null>,
	columnRef: RefObject<HTMLElement | null>,
	on: boolean,
): RefObject<TallColumn | null> {
	// Refs
	const tallRef = useRef<TallColumn | null>(null);

	// Effects
	useEffect(() => {
		const page = document.getElementById("enten-main");
		if (!on || !page || !spacerRef.current || !columnRef.current) return undefined;
		const tall = follow(page, spacerRef.current, columnRef.current);
		tallRef.current = tall;
		return (): void => {
			tall.stop();
			tallRef.current = null;
		};
	}, [on, spacerRef, columnRef]);

	return tallRef;
}
