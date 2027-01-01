import { useCallback, useState } from "react";

export type Size = { width: number; height: number };

/** Calls `onSize` each time the element changes size, until the function it returns is called. */
function followSize(node: HTMLElement, onSize: () => void): () => void {
	const observer = new ResizeObserver(onSize);
	observer.observe(node);
	return (): void => observer.disconnect();
}

/**
 * An element's own size, live. Unlike `useMeasure` it ignores scaling: a page that is still growing into place, or a scaled-down copy,
 * measures as laid out.
 *
 * @example
 * ```tsx
 * const [ref, size] = useSize<HTMLDivElement>();
 * return <div ref={ref}>{size.width}</div>;
 * ```
 */
export default function useSize<E extends HTMLElement>(): [(node: E | null) => (() => void) | undefined, Size] {
	// State
	const [size, setSize] = useState<Size>({ width: 0, height: 0 });

	// Memoized Functions
	const ref = useCallback((node: E | null): (() => void) | undefined => {
		if (!node) return;
		const read = (): void => {
			const { offsetWidth: width, offsetHeight: height } = node;
			setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
		};
		read();
		return followSize(node, read);
	}, []);

	return [ref, size];
}
