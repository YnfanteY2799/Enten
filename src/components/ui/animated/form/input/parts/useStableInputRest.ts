import { useLayoutEffect, useRef, useState } from "react";

import type { InputFieldRowProps } from "@/components/ui/animated/form/input/parts/InputFieldRow.tsx";

type InputRest = InputFieldRowProps["inputRest"];

type AnyHandler = (...args: Array<never>) => unknown;

function shallowEqualEntries(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	for (const key of keys) if (!(key in b) || a[key] !== b[key]) return false;
	return true;
}

/**
 * Stable leftover native-input props: attribute identity is reused when values
 * match; event handlers are ref-forwarded so an inline `onPaste={…}` does not
 * re-render the memoized field row on every parent render.
 */
export default function useStableInputRest(rest: InputRest): InputRest {
	// Refs
	const restRef = useRef<InputRest>(rest);
	const wrappers = useRef<Map<string, AnyHandler>>(new Map());

	// State
	const [merged, setMerged] = useState<InputRest>(rest);

	// Constants
	const next: Record<string, unknown> = {};

	for (const [key, value] of Object.entries(rest)) {
		if (typeof value !== "function") {
			next[key] = value;
			continue;
		}
		let wrapper = wrappers.current.get(key);
		if (!wrapper) {
			wrapper = (...args: Array<never>): unknown => {
				const fn = restRef.current[key as keyof InputRest];
				if (typeof fn === "function") return (fn as AnyHandler)(...args);
			};
			wrappers.current.set(key, wrapper);
		}
		next[key] = wrapper;
	}

	// Handlers are wrapper-stable, so shallow equality covers attrs and handler keys; keep the previous object while nothing changed.
	const unchanged = shallowEqualEntries(merged as Record<string, unknown>, next);
	if (!unchanged) setMerged(next as InputRest);

	// Effects
	useLayoutEffect(() => {
		restRef.current = rest;
	}, [rest]);

	return unchanged ? merged : (next as InputRest);
}
