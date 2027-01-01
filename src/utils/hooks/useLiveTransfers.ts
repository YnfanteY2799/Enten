import { selectTransfers, useTransfersStore } from "@/stores/transfersStore.ts";

import type { Transfer } from "@/types/common.ts";

/**
 * Everything in flight with its live numbers, for the part of the page that shows them.
 *
 * It changes once a second while something downloads. So it is read by the small part that prints the speed, never by a frame
 * around it: the sidebar gets the list without numbers from `useSidebarData`.
 *
 * @example
 * ```ts
 * const transfers = useLiveTransfers();
 * const bps = transfers.reduce((sum, transfer) => sum + transfer.bps, 0);
 * ```
 */
export default function useLiveTransfers(): Array<Transfer> {
	return useTransfersStore(selectTransfers);
}
