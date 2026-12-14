import { FLYOUT_EXIT, FLYOUT_FADE, FLYOUT_SPRING, SCALE_IN } from "../utils/motion.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { TRANSFER_DETAIL_SLOT } from "../utils/flyoutSlots.ts";
import { preloadSlot } from "../utils/slotCache.ts";
import { FLYOUT_GLASS } from "../utils/chrome.ts";
import FlyoutChrome from "./FlyoutChrome.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect } from "react";

import type { SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { FlyoutState } from "../utils/sidebar-types.ts";
import type { SidebarData, SidebarItemDef } from "../utils/utils.ts";
import type { ReactNode } from "react";

type RailFlyoutProps = {
	/** Keyboard opens: fade only, no spring or morph. */
	instant?: boolean;
	season: SceneTheme | null;
	data: SidebarData;
	/** Nav items; their flyout slot bodies are fetched as soon as the rail mounts. */
	items: ReadonlyArray<SidebarItemDef>;
	/** Highlighted in a child list. */
	activeChildId?: string;
	/** A child link in the card was picked. */
	onPick: () => void;
	/** Escape / ArrowLeft in the card's child list: back to the rail tile. */
	onReturn: () => void;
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
 * Slot bodies preload on mount so the first hover renders them without a Suspense gap.
 *
 * @example
 * ```tsx
 * <RailFlyout flyout={flyout} items={items} onPick={close} data={data} season={season} instant={flyoutInstant} onEnter={cancelTimers} onLeave={(): void => closeFlyout(80)} />
 * ```
 */
export default function RailFlyout({
	flyout,
	items,
	activeChildId,
	onPick,
	onReturn,
	data,
	season,
	instant = false,
	onEnter,
	onLeave,
}: RailFlyoutProps): ReactNode {
	// Hooks
	const calm = Boolean(useReducedMotion()) || instant;

	// Functions
	function preloadSlots(): void {
		preloadSlot(TRANSFER_DETAIL_SLOT.load);
		for (const item of items) if (item.flyout) preloadSlot(item.flyout.load);
	}

	// Effects
	useEffect(preloadSlots, [items]);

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
					className={cn("fixed z-60 overflow-hidden text-popover-foreground", flyout.item.flyout?.wide === true ? "w-80" : "w-72", FLYOUT_GLASS)}
				>
					<m.div layout={calm ? false : "position"}>
						<m.div key={flyout.item.id} initial="hidden" animate="show">
							<FlyoutChrome item={flyout.item} data={data} season={season} activeChildId={activeChildId} onPick={onPick} onReturn={onReturn} />
						</m.div>
					</m.div>
				</m.div>
			)}
		</AnimatePresence>
	);
}
