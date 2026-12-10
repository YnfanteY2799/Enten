import { useCallback, useLayoutEffect, useState } from "react";

import type { UseMeasureRect, UseMeasureRef, UseMeasureResult } from "@/types/hooks.ts";

export const defaultMeasureRect: UseMeasureRect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, bottom: 0, right: 0 };

function readRect(element: Element): UseMeasureRect {
	const { x, y, width, height, top, left, bottom, right } = element.getBoundingClientRect();
	return { x, y, width, height, top, left, bottom, right };
}

function rectsEqual(a: UseMeasureRect, b: UseMeasureRect): boolean {
	return (
		a.x === b.x &&
		a.y === b.y &&
		a.width === b.width &&
		a.height === b.height &&
		a.top === b.top &&
		a.left === b.left &&
		a.bottom === b.bottom &&
		a.right === b.right
	);
}

/**
 * Live border-box rect of an element via `ResizeObserver`.
 *
 * `ref` is a callback so the observer attaches on mount (including conditional
 * children) and tears down on unmount. Unchanged measurements reuse the previous
 * object so subscribers do not re-render.
 *
 * @example
 * ```tsx
 * const [ref, rect] = useMeasure<HTMLDivElement>();
 * return <div ref={ref} style={{ height: rect.height }} />;
 * ```
 */
export default function useMeasure<E extends Element = Element>(): UseMeasureResult<E> {
	// State
	const [rect, setRect] = useState<UseMeasureRect>(defaultMeasureRect);
	const [element, setElement] = useState<E | null>(null);

	// Memoized Functions
	const ref = useCallback<UseMeasureRef<E>>((node: E | null): void => {
		setElement(node);
		if (!node) setRect(defaultMeasureRect);
	}, []);

	// Functions
	function observeElement(): (() => void) | undefined {
		if (!element || typeof ResizeObserver === "undefined") return;

		function commitRect(next: UseMeasureRect): void {
			setRect((prev: UseMeasureRect): UseMeasureRect => (rectsEqual(prev, next) ? prev : next));
		}

		commitRect(readRect(element));

		const observer = new ResizeObserver((): void => commitRect(readRect(element)));
		observer.observe(element);
		return (): void => observer.disconnect();
	}

	// Effects
	// ponytail: plain useLayoutEffect — Enten is a Tauri SPA with no SSR, so Liss's useIsomorphicLayout shim is not needed.
	useLayoutEffect(observeElement, [element]);

	return [ref, rect];
}
