import { AnimatePresence, LayoutGroupContext } from "motion/react";
import { useMemo, type ReactNode } from "react";

type StackPlaceProps = {
	/** Stable. The tray goes with the next drawing. */
	onFold: () => void;
	/** The tray while it is open. */
	children: ReactNode;
};

/**
 * Where the tray of a story comes and goes. When it goes, the gap between the rows goes with it, and the cards after it glide over that.
 *
 * Trap: a card only glides when it is drawn in the same step that moves it. `onExitComplete` comes after that step, and `forceRender` in it.
 *
 * @example
 * ```tsx
 * <StackPlace onFold={redraw}>{open && <StackTray … />}</StackPlace>
 * ```
 */
export default function StackPlace({ onFold, children }: StackPlaceProps): ReactNode {
	// Memoized Constants
	const group = useMemo(() => ({ forceRender: onFold }), [onFold]);

	return (
		<LayoutGroupContext.Provider value={group}>
			<AnimatePresence initial={false}>{children}</AnimatePresence>
		</LayoutGroupContext.Provider>
	);
}
