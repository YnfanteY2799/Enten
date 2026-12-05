import { useCallback, useLayoutEffect, useRef, type Ref, type RefCallback } from "react";

/**
 * Writes `value` to a React ref, whether it is a callback ref or a ref object.
 *
 * @param ref - Target ref (callback, object, or absent).
 * @param value - DOM node to assign, or `null` when React detaches the ref.
 */
export function assignRef<T>(ref: Ref<T> | undefined | null, value: T | null): void {
	if (typeof ref === "function") ref(value);
	else if (ref) ref.current = value;
}

function refsChanged<T>(prev: Array<Ref<T> | undefined | null>, next: Array<Ref<T> | undefined | null>): boolean {
	if (prev.length !== next.length) return true;
	for (let i = 0; i < prev.length; i++) if (prev[i] !== next[i]) return true;
	return false;
}

/**
 * Returns a ref callback that forwards a node to every ref in `refs`.
 *
 * **Do not** pass the result to `ref={...}` inside a React component — a new
 * function is created on each call, so React will detach and re-attach on every
 * render. Use {@link useMergedRefs} in components instead.
 *
 * @example
 * ```ts
 * const setRefs = mergeRefs(localRef, forwardedRef);
 * setRefs(element);
 * setRefs(null);
 * ```
 */
export function mergeRefs<T>(...refs: Array<Ref<T> | undefined | null>): RefCallback<T> {
	return (node) => {
		for (const ref of refs) assignRef(ref, node);
	};
}

/**
 * Returns a **stable** ref callback that forwards to the latest ref list.
 *
 * The callback identity never changes, so React does not detach on parent
 * re-renders. When the ref *list* changes, the previous exclusive refs are
 * nulled and the current node is written to the new list (so `ref={cond ? a : b}`
 * after mount still lands on `b`).
 *
 * Prefer memoized callback refs or ref objects from parents — an inline
 * `(node) => …` passed into this hook still changes every render and is
 * re-invoked from layout.
 *
 * @example
 * ```tsx
 * const mergedRef = useMergedRefs(localRef, forwardedRef);
 * return <input ref={mergedRef} />;
 * ```
 */
export default function useMergedRefs<T>(...refs: Array<Ref<T> | undefined | null>): RefCallback<T> {
	// Refs
	const refsRef = useRef(refs);
	const prevRefsRef = useRef(refs);
	const nodeRef = useRef<T | null>(null);

	// Memoized Functions
	const callback = useCallback((node: T | null): void => {
		nodeRef.current = node;
		for (const ref of refsRef.current) assignRef(ref, node);
	}, []);

	function syncRefsWhenListChanges(): void {
		const prev = prevRefsRef.current;
		refsRef.current = refs;
		const next = refs;
		if (!refsChanged(prev, next)) return;

		const node = nodeRef.current;
		const nextSet = new Set(next);
		for (const ref of prev) if (!nextSet.has(ref)) assignRef(ref, null);
		if (node !== null) for (const ref of next) assignRef(ref, node);
		prevRefsRef.current = next;
	}

	// Effects
	useLayoutEffect(syncRefsWhenListChanges);

	return callback;
}
