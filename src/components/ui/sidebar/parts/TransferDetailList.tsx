import TransferDetailRow from "./TransferDetailRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";

import type { SidebarData } from "@/types/nav.ts";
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
	// Hooks
	const t = useT();

	// Constants
	const transfers = data.transfers;

	return transfers.length === 0 ? (
		<FlyoutEmpty>{t("sidebar.transfers.empty")}</FlyoutEmpty>
	) : (
		<ul className="flex flex-col gap-1">
			{transfers.map((transfer, i) => (
				<TransferDetailRow key={transfer.id} transfer={transfer} index={i} />
			))}
		</ul>
	);
}
