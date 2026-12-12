import { FLYOUT_EXIT, FLYOUT_FADE, FLYOUT_SPRING, SCALE_IN } from "../utils/motion.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FLYOUT_GLASS } from "../utils/chrome.ts";
import FlyoutChrome from "./FlyoutChrome.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { FlyoutState } from "../utils/sidebar-types.ts";
import type { SidebarData } from "../utils/utils.ts";
import type { ReactNode } from "react";

type RailFlyoutProps = {
	/** Keyboard opens: fade only, no spring or morph. */
	instant?: boolean;
	season: SceneTheme | null;
	data: SidebarData;
	onEnter: () => void;
	flyout: FlyoutState;
	onLeave: () => void;
};

/**
 * Collapsed-rail preview card. One card lives for the whole hover session:
 * it springs out of the hovered icon (scale from the icon's height, slide from
 * the rail), and when the pointer moves to another icon it glides and resizes
 * to the new item while the rows inside swap and re-stagger.
 *
 * Trap: the card keeps one presence key; keying it per item would re-enter it
 * on every hover. The inner `layout="position"` wrapper undoes the card's
 * resize scale so text never stretches. Do not add `popLayout` or switch the
 * card to `layout="size"`: that combo breaks motion 15.0.1.
 * Reduced motion and keyboard opens fade only.
 *
 * @example
 * ```tsx
 * <RailFlyout flyout={flyout} data={data} season={season} instant={flyoutInstant} onEnter={cancelTimers} onLeave={(): void => closeFlyout(80)} />
 * ```
 */
export default function RailFlyout({ flyout, data, season, instant = false, onEnter, onLeave }: RailFlyoutProps): ReactNode {
	// Hooks
	const calm = Boolean(useReducedMotion()) || instant;

	return (
		<AnimatePresence>
			{flyout !== null && (
				<m.div
					key="rail-flyout"
					role="tooltip"
					layout={!calm}
					onMouseEnter={onEnter}
					onMouseLeave={onLeave}
					data-flyout={flyout.item.id}
					id={`enten-flyout-${flyout.item.id}`}
					animate={{ opacity: 1, scale: 1, x: 0 }}
					initial={calm ? { opacity: 0 } : { opacity: 0, scale: SCALE_IN, x: -8 }}
					transition={calm ? FLYOUT_FADE : { ...FLYOUT_SPRING, opacity: FLYOUT_FADE }}
					exit={calm ? { opacity: 0, transition: FLYOUT_EXIT } : { opacity: 0, scale: 0.97, x: -4, transition: FLYOUT_EXIT }}
					style={{ top: flyout.top, left: flyout.left, borderRadius: 16, transformOrigin: `0px ${String(flyout.originY - flyout.top)}px` }}
					data-enten-glass="flyout"
					className={cn("fixed z-60 overflow-hidden text-popover-foreground", flyout.item.flyout === "transfer-detail" ? "w-80" : "w-72", FLYOUT_GLASS)}
				>
					<m.div layout={calm ? false : "position"}>
						<m.div key={flyout.item.id} initial="hidden" animate="show">
							<FlyoutChrome item={flyout.item} data={data} season={season} />
						</m.div>
					</m.div>
				</m.div>
			)}
		</AnimatePresence>
	);
}
