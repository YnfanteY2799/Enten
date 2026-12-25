import { PresenceContext } from "motion/react";
import { useContext, useMemo, type ReactNode } from "react";

/**
 * Inside an `AnimatePresence` child, lets what is under it mount, change and unmount freely while the child leaves: only the child itself
 * animates out, and nothing under it can hold the leave up. It keeps the presence's `initial`, so what appears on the first paint still
 * appears without animating.
 *
 * Why: a motion component with `exit` that mounts inside a child already leaving (Fresh from your sources answering during the switch to
 * the results) registers as one more exit to wait for, but its exit never starts, since the leave began before it existed. With
 * `mode="wait"` the next child then never came in: a search opened from the address, or answered within half a second, stayed on the open
 * page, faded out.
 *
 * @example
 * ```tsx
 * <AnimatePresence mode="wait"><m.div key={state} exit={{ opacity: 0 }}><PresenceShield>{body}</PresenceShield></m.div></AnimatePresence>
 * ```
 */
export default function PresenceShield({ children }: { children: ReactNode }): ReactNode {
	// Hooks
	const parent = useContext(PresenceContext);
	const id = parent?.id;
	const initial = parent?.initial;
	const custom = parent?.custom;

	// Memoized Constants
	const value = useMemo(
		() => (id === undefined ? null : { id, initial, custom, isPresent: true, onExitComplete: undefined, register: () => () => undefined }),
		[id, initial, custom],
	);

	return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}
