import { slotBody } from "../utils/slotCache.ts";
import { Suspense, type ReactNode } from "react";

import type { FlyoutSlot, SidebarData, SidebarItemDef } from "../utils/utils.ts";

type FlyoutBodyProps = { slot: FlyoutSlot; item: SidebarItemDef; data: SidebarData };

/**
 * The item's flyout slot body inside a rail flyout. The header already carries the
 * summary line, so bodies only list things. Items without a slot have no body.
 *
 * Trap: every row in a body is a `FlyoutRow` so the stagger replays when the card swaps items.
 *
 * @example
 * ```tsx
 * {item.flyout && <FlyoutBody slot={item.flyout} item={item} data={data} />}
 * ```
 */
export default function FlyoutBody({ slot, item, data }: FlyoutBodyProps): ReactNode {
	// Constants
	const Body = slotBody(slot.load);

	return (
		<Suspense fallback={null}>
			<Body data={data} item={item} />
		</Suspense>
	);
}
