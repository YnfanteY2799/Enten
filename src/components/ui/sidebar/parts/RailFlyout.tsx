import { AnimatePresence, m, useReducedMotion } from "motion/react";
import FlyoutChrome from "./FlyoutChrome.tsx";
import { FLYOUT_GLASS } from "../utils/chrome.ts";
import GooFlyout from "./GooFlyout.tsx";
import { useId, type ReactNode } from "react";
import { EASE_OUT } from "../utils/motion.ts";

import type { FlyoutState } from "../utils/sidebar-types.ts";
import type { SidebarData } from "../utils/types.ts";

type RailFlyoutProps = {
	/** Keyboard / reduced-motion: fade only, no droplet travel. */
	instant?: boolean;
	data: SidebarData;
	onEnter: () => void;
	flyout: FlyoutState;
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
						key={`${flyout.item.id}-${String(flyout.generation)}`}
						role="tooltip"
						onMouseEnter={onEnter}
						onMouseLeave={onLeave}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						data-flyout={flyout.item.id}
						transition={{ duration: 0.16, ease }}
						id={`enten-flyout-${flyout.item.id}`}
						style={{ top: flyout.top, left: flyout.left }}
						exit={{ opacity: 0, transition: { duration: 0.14, ease } }}
						className={`fixed z-60 overflow-hidden rounded-2xl text-popover-foreground ${flyout.item.flyout === "transfer-detail" ? "w-80" : "w-67"} ${FLYOUT_GLASS}`}
					>
						<FlyoutChrome item={flyout.item} data={data} />
					</m.div>
				) : (
					<GooFlyout
						key={`${flyout.item.id}-${String(flyout.generation)}`}
						flyout={flyout}
						data={data}
						filterId={filterId}
						ease={ease}
						onEnter={onEnter}
						onLeave={onLeave}
					/>
				))}
		</AnimatePresence>
	);
}
