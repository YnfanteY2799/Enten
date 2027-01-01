import { useLayoutEffect, useRef, useState } from "react";

type Calls = Record<string, (...args: Array<never>) => void>;

/**
 * The same handlers in an object that never changes, each one calling the handler of the last render.
 *
 * Why: a list gives one set of handlers to every row. Made new on each render, it makes a memoized row draw again every time the
 * list does, for nothing. With this the rows keep the object they have, and still run today's handler.
 *
 * Trap: only for handlers that run after the render, on a click or a key. Called while rendering, one would run the handler of the
 * render before. The names are those of the first render: a handler added later is not there.
 *
 * @example
 * ```ts
 * const commands = useSteadyCalls({ pause: (id: number) => void actions.pause(id), open: onOpen });
 * <Row commands={commands} />; // the same `commands` on every render
 * ```
 */
export default function useSteadyCalls<T extends Calls>(calls: T): T {
	// Refs
	const liveRef = useRef<T>(calls);

	// State
	const [steady] = useState<T>((): T => {
		const made: Calls = {};
		for (const name of Object.keys(calls)) made[name] = (...args): void => liveRef.current[name]?.(...args);
		// Built from the names of `calls`, so it has the same ones, which the loop cannot tell the compiler.
		return made as T;
	});

	// Effects
	useLayoutEffect(() => {
		liveRef.current = calls;
	});

	return steady;
}
