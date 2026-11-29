import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useId, type ReactNode } from "react";
import { EASE_OUT } from "./motion.ts";
import { FLYOUT_GLASS } from "./utils/chrome.ts";
import FlyoutChrome from "./parts/FlyoutChrome.tsx";
import GooFlyout from "./parts/GooFlyout.tsx";

import type { FlyoutState } from "./sidebar-types.ts";
import type { SidebarData } from "./utils/types.ts";

type RailFlyoutProps = {
	flyout: FlyoutState;
	data: SidebarData;
	/** Keyboard / reduced-motion: fade only, no droplet travel. */
	instant?: boolean;
	onEnter: () => void;
	onLeave: () => void;
};

/**
 * Collapsed-rail preview panel. Uses a gooey blob morph unless reduced motion
 * or an instant (keyboard) open is requested, in which case it fades only.
 *
 * Trap: the goo filter must be disabled before the exit finishes, or a leftover
 * droplet sits next to the icon.
 *
 * @example
 * ```tsx
 * <RailFlyout flyout={flyout} data={data} instant={flyoutInstant} onEnter={cancelTimers} onLeave={(): void => closeFlyout(80)} />
 * ```
 */
export default function RailFlyout({ flyout, data, instant = false, onEnter, onLeave }: RailFlyoutProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion()) || instant;
	const rawId = useId().replace(/:/g, "");

	// Constants
	const ease = [...EASE_OUT] as [number, number, number, number];
	const filterId = `enten-goo-flyout-${rawId}`;

	return (
		<AnimatePresence>
			{flyout &&
				(reduce ? (
					<m.div
						key={flyout.item.id}
						role="tooltip"
						id={`enten-flyout-${flyout.item.id}`}
						onMouseEnter={onEnter}
						onMouseLeave={onLeave}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0, transition: { duration: 0.14, ease } }}
						transition={{ duration: 0.16, ease }}
						style={{ top: flyout.top, left: flyout.left }}
						data-flyout={flyout.item.id}
						className={`text-popover-foreground fixed z-[60] w-[268px] overflow-hidden rounded-2xl ${FLYOUT_GLASS}`}
					>
						<FlyoutChrome item={flyout.item} data={data} />
					</m.div>
				) : (
					<GooFlyout key={flyout.item.id} flyout={flyout} data={data} filterId={filterId} ease={ease} onEnter={onEnter} onLeave={onLeave} />
				))}
		</AnimatePresence>
	);
}
