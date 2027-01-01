import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

/** How far a section was pulled and where it is held, in Home's pixels. */
export type Pull = { across: number; by: number; origin: string };

/** What is dragged, and where the pointer is in the window of the app. */
export type Spot = { id: string; x: number; y: number };

/** A section on its way, and the one it would land before (`null`: the end). */
export type PreviewDrag = { id: string; pull: Pull; before: string | null };

type UsePreviewDragOptions = {
	/** The window that scrolls. Its sections carry `data-section`, and `data-beside` when they share their row. */
	frameRef: RefObject<HTMLElement | null>;
	scale: number;
	/** The sections in the window, in reading order. */
	ids: ReadonlyArray<string>;
	/** Where it would land, for a page that is more than one list. Without it, before the first section of `ids` that the pointer is ahead of. */
	placeAt?: (spot: Spot) => string | null;
	onDrop: (id: string, before: string | null) => void;
};

type Held = { id: string; origin: string; pointer: number; startX: number; startY: number; x: number; y: number; scrolled: number; moving: boolean };

/** Less than this is a press. */
const SLACK_PX = 6;
/** Near an edge the window scrolls by itself, so a section can travel further than it shows. */
const EDGE_PX = 48;
const EDGE_SPEED = 11;

/** Where `id` already is: landing there changes nothing. */
export function nextOf(ids: ReadonlyArray<string>, id: string): string | null {
	return ids[ids.indexOf(id) + 1] ?? null;
}

/**
 * Drags a section of the live preview, or of the Calendar, to another place, or beside another one that shares its row. The others stay put and a line shows where it lands: sections are of very different
 * heights, and tall ones changing places under the pointer are hard to follow.
 *
 * Trap: the browser sends a click after a drop. Ask `dragged()` in the click handler and do nothing when it says yes.
 *
 * @example
 * ```tsx
 * const { drag, grab, dragged } = usePreviewDrag({ frameRef, scale, ids, onDrop });
 * <button onPointerDown={(event) => grab(event, id)} onClick={() => dragged() || select(id)} />
 * ```
 */
export default function usePreviewDrag({ frameRef, scale, ids, placeAt, onDrop }: UsePreviewDragOptions): {
	drag: PreviewDrag | null;
	grab: (event: ReactPointerEvent, id: string) => void;
	dragged: () => boolean;
} {
	// Refs
	const heldRef = useRef<Held | null>(null);
	const draggedRef = useRef<boolean>(false);

	// State
	const [holding, setHolding] = useState<boolean>(false);
	const [drag, setDrag] = useState<PreviewDrag | null>(null);

	// Functions
	function placeIn(frame: HTMLElement, { id: held, x, y }: Spot): string | null {
		const before = ids.find((id) => {
			const section = id === held ? null : frame.querySelector<HTMLElement>(`[data-section="${CSS.escape(id)}"]`);
			if (!section) return false;
			const { left, top, width, height } = section.getBoundingClientRect();
			// In a row of its own it is over or under it; beside others, before or after it.
			if (section.dataset.beside === undefined) return y < top + height / 2;
			return y < top || (y < top + height && x < left + width / 2);
		});
		return before ?? null;
	}

	const follow = useEffectEvent((): void => {
		const held = heldRef.current;
		const frame = frameRef.current;
		if (!held || !frame) return;
		if (!held.moving && Math.hypot(held.x - held.startX, held.y - held.startY) < SLACK_PX) return;
		held.moving = true;
		const before = placeAt ? placeAt(held) : placeIn(frame, held);
		const by = (held.y - held.startY + frame.scrollTop - held.scrolled) / scale;
		const across = (held.x - held.startX) / scale;
		setDrag({ id: held.id, pull: { across, by, origin: held.origin }, before });
	});

	const drop = useEffectEvent((keep: boolean): void => {
		const held = heldRef.current;
		heldRef.current = null;
		draggedRef.current = held?.moving === true;
		// Only the click of this release is not a press. After Escape the button is still down.
		const free = (): void =>
			void window.setTimeout(() => {
				draggedRef.current = false;
			}, 0);
		if (keep) free();
		else window.addEventListener("pointerup", free, { once: true });
		setHolding(false);
		setDrag(null);
		if (keep && held?.moving && drag && drag.before !== nextOf(ids, held.id)) onDrop(held.id, drag.before);
	});

	// Effects
	useEffect(() => {
		if (!holding) return;
		let frameId = 0;
		const creep = (): void => {
			const held = heldRef.current;
			const frame = frameRef.current;
			if (held?.moving && frame) {
				const { top, bottom } = frame.getBoundingClientRect();
				const step = held.y < top + EDGE_PX ? -EDGE_SPEED : held.y > bottom - EDGE_PX ? EDGE_SPEED : 0;
				const was = frame.scrollTop;
				if (step !== 0) frame.scrollTop += step;
				if (frame.scrollTop !== was) follow();
			}
			frameId = requestAnimationFrame(creep);
		};
		const move = (event: PointerEvent): void => {
			const held = heldRef.current;
			if (!held || event.pointerId !== held.pointer) return;
			held.x = event.clientX;
			held.y = event.clientY;
			follow();
		};
		const up = (event: PointerEvent): void => {
			if (event.pointerId === heldRef.current?.pointer) drop(true);
		};
		const cancel = (): void => drop(false);
		const key = (event: KeyboardEvent): void => {
			if (event.key === "Escape") drop(false);
		};
		frameId = requestAnimationFrame(creep);
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		window.addEventListener("pointercancel", cancel);
		window.addEventListener("blur", cancel);
		window.addEventListener("keydown", key);
		return (): void => {
			cancelAnimationFrame(frameId);
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("pointercancel", cancel);
			window.removeEventListener("blur", cancel);
			window.removeEventListener("keydown", key);
		};
	}, [holding, frameRef]);

	function grab(event: ReactPointerEvent, id: string): void {
		const frame = frameRef.current;
		const section = frame?.querySelector(`[data-section="${CSS.escape(id)}"]`);
		if (event.button !== 0 || !frame || !section) return;
		const { left, top } = section.getBoundingClientRect();
		draggedRef.current = false;
		heldRef.current = {
			id,
			origin: `${(event.clientX - left) / scale}px ${(event.clientY - top) / scale}px`,
			pointer: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			x: event.clientX,
			y: event.clientY,
			scrolled: frame.scrollTop,
			moving: false,
		};
		setHolding(true);
	}

	function dragged(): boolean {
		return draggedRef.current;
	}

	return { drag, grab, dragged };
}
