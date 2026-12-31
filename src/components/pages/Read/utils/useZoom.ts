import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { isControl } from "./view.ts";

const MOST = 5;
/** What a double click goes to. */
const CLOSER = 2;
/** Less than this and it was a click. */
const DRAG_PX = 6;
/** The second click of two comes within this. */
const DOUBLE_MS = 230;
/** How much of the width turns the page, on each side. */
const EDGE = 0.3;

type Point = { x: number; y: number };

type Zoom = {
	/** 1: as it fits. */
	zoom: number;
	/** For the element that holds the pages. */
	hand: {
		onPointerDown: (event: PointerEvent<HTMLElement>) => void;
		onPointerMove: (event: PointerEvent<HTMLElement>) => void;
		onPointerUp: (event: PointerEvent<HTMLElement>) => void;
		onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
	};
};

/**
 * What the pointer does with a page: a click at the side turns it, one in the middle shows the bars, a double click there goes closer, and a page
 * that is larger than the window is dragged. Ctrl and the wheel, or two fingers, zoom.
 *
 * `of`: what is on the screen. When it changes, the zoom is gone.
 *
 * @example
 * ```tsx
 * const { zoom, hand } = useZoom({ scroller, root, of: index, edges: true, onSide: turn, onMiddle: toggleBars });
 * ```
 */
export default function useZoom({
	root,
	scroller,
	of,
	edges,
	onSide,
	onMiddle,
}: {
	root: RefObject<HTMLElement | null>;
	/** The one that is on the screen. */
	scroller: RefObject<HTMLElement | null>;
	of: number;
	edges: boolean;
	onSide: (side: "left" | "right") => void;
	onMiddle: () => void;
}): Zoom {
	// Refs
	const fingers = useRef<Map<number, Point>>(new Map());
	const drag = useRef<{ from: Point; left: number; top: number; moved: boolean } | null>(null);
	const pinch = useRef<{ apart: number; zoom: number } | null>(null);
	/** What stays where it is while it gets larger: a place in the window, and in the page as a part of it. */
	const anchor = useRef<{ at: Point; part: Point } | null>(null);
	const clicked = useRef<number | null>(null);

	// State
	const [near, setNear] = useState<{ of: number; by: number }>({ of, by: 1 });

	// Constants
	const zoom = near.of === of ? near.by : 1;

	// Functions
	function zoomTo(by: number, clientX: number, clientY: number): void {
		const element = scroller.current;
		if (!element) return;
		const next = Math.min(MOST, Math.max(1, by));
		if (next === zoom) return;
		const box = element.getBoundingClientRect();
		const at = { x: clientX - box.left, y: clientY - box.top };
		anchor.current = {
			at,
			part: { x: (element.scrollLeft + at.x) / element.scrollWidth, y: (element.scrollTop + at.y) / element.scrollHeight },
		};
		setNear({ of, by: next });
	}

	function apart(): number {
		const [a, b] = [...fingers.current.values()];
		return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
	}

	function click(clientX: number, clientY: number): void {
		const box = root.current?.getBoundingClientRect();
		if (!box) return;
		const part = (clientX - box.left) / box.width;
		if (edges && part < EDGE) onSide("left");
		else if (edges && part > 1 - EDGE) onSide("right");
		else if (clicked.current === null) {
			clicked.current = window.setTimeout(() => {
				clicked.current = null;
				onMiddle();
			}, DOUBLE_MS);
		} else {
			window.clearTimeout(clicked.current);
			clicked.current = null;
			zoomTo(zoom > 1 ? 1 : CLOSER, clientX, clientY);
		}
	}

	function lift({ pointerId }: PointerEvent<HTMLElement>): boolean {
		const alone = fingers.current.size === 1;
		fingers.current.delete(pointerId);
		const still = alone && drag.current !== null && !drag.current.moved;
		if (fingers.current.size < 2) pinch.current = null;
		if (fingers.current.size === 0) drag.current = null;
		return still;
	}

	// Memoized Functions
	const onWheel = useEffectEvent((event: WheelEvent): void => {
		if (!event.ctrlKey) return;
		// Else the whole window gets larger.
		event.preventDefault();
		zoomTo(zoom * Math.exp(-event.deltaY / 300), event.clientX, event.clientY);
	});

	// Effects
	useEffect(() => {
		const element = root.current;
		// Not by React: it listens passively, and then nothing can be prevented.
		element?.addEventListener("wheel", onWheel, { passive: false });
		return (): void => {
			element?.removeEventListener("wheel", onWheel);
			if (clicked.current !== null) window.clearTimeout(clicked.current);
		};
	}, [root]);

	useLayoutEffect(() => {
		const element = scroller.current;
		const kept = anchor.current;
		anchor.current = null;
		// Read, so that it runs when the zoom is another one.
		void zoom;
		if (!element || !kept) return;
		element.scrollLeft = kept.part.x * element.scrollWidth - kept.at.x;
		element.scrollTop = kept.part.y * element.scrollHeight - kept.at.y;
	}, [zoom, scroller]);

	return {
		zoom,
		hand: {
			onPointerDown: (event) => {
				if (event.button !== 0 || isControl(event.target)) return;
				event.currentTarget.setPointerCapture(event.pointerId);
				fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
				const element = scroller.current;
				if (fingers.current.size === 2) {
					pinch.current = { apart: apart(), zoom };
					if (drag.current) drag.current.moved = true;
				} else if (element) {
					drag.current = { from: { x: event.clientX, y: event.clientY }, left: element.scrollLeft, top: element.scrollTop, moved: false };
				}
			},
			onPointerMove: (event) => {
				if (!fingers.current.has(event.pointerId)) return;
				fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
				if (pinch.current) {
					const [a, b] = [...fingers.current.values()];
					if (a && b && pinch.current.apart > 0) zoomTo((pinch.current.zoom * apart()) / pinch.current.apart, (a.x + b.x) / 2, (a.y + b.y) / 2);
					return;
				}
				const element = scroller.current;
				const { current } = drag;
				if (!element || !current) return;
				const x = event.clientX - current.from.x;
				const y = event.clientY - current.from.y;
				if (Math.hypot(x, y) > DRAG_PX) current.moved = true;
				if (!current.moved) return;
				element.scrollLeft = current.left - x;
				element.scrollTop = current.top - y;
			},
			onPointerUp: (event) => {
				if (lift(event)) click(event.clientX, event.clientY);
			},
			onPointerCancel: (event) => void lift(event),
		},
	};
}
