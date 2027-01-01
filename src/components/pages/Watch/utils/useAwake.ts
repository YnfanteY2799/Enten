import { useEffect, useEffectEvent, useRef, useState } from "react";

/** The controls go this long after the pointer stopped. */
const REST_MS = 2800;

/**
 * Whether someone is at the controls: `wake` says so, and it ends by itself a while after.
 *
 * @example
 * ```ts
 * const { awake, wake } = useAwake();
 * ```
 */
export default function useAwake(): { awake: boolean; wake: () => void } {
	// Refs
	const restRef = useRef<number | null>(null);

	// State
	const [awake, setAwake] = useState<boolean>(true);

	// Functions
	function wake(): void {
		setAwake(true);
		if (restRef.current !== null) window.clearTimeout(restRef.current);
		restRef.current = window.setTimeout(() => setAwake(false), REST_MS);
	}

	// Memoized Functions
	const first = useEffectEvent(wake);

	// Effects
	useEffect(() => {
		first();
		return (): void => {
			if (restRef.current !== null) window.clearTimeout(restRef.current);
		};
	}, []);

	return { awake, wake };
}
