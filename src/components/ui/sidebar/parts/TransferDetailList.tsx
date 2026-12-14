import TransferDetailRow from "./TransferDetailRow.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";

import type { SidebarData } from "../utils/utils.ts";
import type { ReactNode } from "react";

type TransferDetailListProps = { data: SidebarData };

/**
 * Per-transfer detail list for the Transfers flyout. The totals live in the flyout header line.
 * Peers, seeds, upload and queue position are omitted: the live data does not have them.
 *
 * @example
 * ```tsx
 * <TransferDetailList data={data} />
 * ```
 */
export default function TransferDetailList({ data }: TransferDetailListProps): ReactNode {
	// Constants
	const transfers = data.transfers;

	return transfers.length === 0 ? (
		<FlyoutEmpty>Nothing in the queue. Downloads you start show up here.</FlyoutEmpty>
	) : (
		<ul className="flex flex-col gap-1">
			{transfers.map((transfer, i) => (
				<TransferDetailRow key={transfer.id} transfer={transfer} index={i} />
			))}
		</ul>
	);
}
