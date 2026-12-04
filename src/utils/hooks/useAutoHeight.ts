import { useCallback, useLayoutEffect, useRef, useState, type DependencyList, type RefCallback } from "react";

type AutoHeightOptions = {
	/** Add the parent's padding + border when the parent is `border-box`. @default true */
	includeParentBox?: boolean;
	/** Add this element's own padding + border when it is `border-box`. @default false */
	includeSelfBox?: boolean;
};

const DEFAULT_OPTIONS: AutoHeightOptions = { includeParentBox: true, includeSelfBox: false };

function borderBoxExtra(el: Element): number {
	const cs = getComputedStyle(el);
	if (cs.boxSizing !== "border-box") return 0;
	const paddingY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
	const borderY = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
	return paddingY + borderY;
}

/**
 * Measures an element's height and keeps it in sync via `ResizeObserver`.
 *
 * `ref` is a **callback** ref so the observer attaches when the node mounts
 * (including conditional children) and tears down when it unmounts. Passing a
 * `useRef` object here would miss the first attach after a late mount.
 *
 * ResizeObserver already runs before paint — height is committed in that
 * callback, not deferred to `requestAnimationFrame`.
 *
 * @example
 * ```tsx
 * const { ref, height } = useAutoHeight<HTMLDivElement>([children]);
 * return (
 *   <div style={{ height, overflow: "hidden" }}>
 *     <div ref={ref}>{children}</div>
 *   </div>
 * );
 * ```
 */
export default function useAutoHeight<T extends HTMLElement = HTMLDivElement>(
	deps: DependencyList = [],
	options: AutoHeightOptions = DEFAULT_OPTIONS,
): { ref: RefCallback<T>; height: number } {
	// Refs
	const nodeRef = useRef<T | null>(null);

	// State
	const [element, setElement] = useState<T | null>(null);
	const [height, setHeight] = useState<number>(0);

	// Constants
	const includeParentBox = options.includeParentBox ?? true;
	const includeSelfBox = options.includeSelfBox ?? false;

	// Memoized Functions
	const ref = useCallback<RefCallback<T>>((node) => {
		nodeRef.current = node;
		setElement(node);
		if (!node) setHeight(0);
	}, []);

	const measure = useCallback((): number => {
		const el = nodeRef.current;
		if (!el) return 0;

		const base = el.getBoundingClientRect().height || 0;
		let extra = 0;
		if (includeParentBox && el.parentElement) extra += borderBoxExtra(el.parentElement);
		if (includeSelfBox) extra += borderBoxExtra(el);

		const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
		return Math.ceil((base + extra) * dpr) / dpr;
	}, [includeParentBox, includeSelfBox]);

	const commitHeight = useCallback((next: number): void => {
		setHeight((prev) => (prev === next ? prev : next));
	}, []);

	function observeHeight(): (() => void) | undefined {
		if (!element) return;

		commitHeight(measure());

		const ro = new ResizeObserver(() => commitHeight(measure()));
		ro.observe(element);
		if (includeParentBox && element.parentElement) ro.observe(element.parentElement);
		return () => ro.disconnect();
	}

	function remeasureOnDeps(): void {
		commitHeight(measure());
	}

	// Effects
	useLayoutEffect(observeHeight, [commitHeight, element, includeParentBox, measure]);
	useLayoutEffect(remeasureOnDeps, [commitHeight, measure, ...deps]);

	return { ref, height };
}
