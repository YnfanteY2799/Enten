import { useCallback, useState } from "react";

export type Size = { width: number; height: number };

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
		const observer = new ResizeObserver(read);
		observer.observe(node);
		return (): void => observer.disconnect();
	}, []);

	return [ref, size];
}
