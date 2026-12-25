import { formatSpeed } from "@/utils/functions/helpers.ts";
import { splitTransferTitle, transferStateLabel } from "../utils/transferFormat.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { ReactNode } from "react";

type TransferGlanceProps = { data: SidebarData };

/**
 * Compact Downloads flyout: the first three transfers with a thin bar each.
 * The counts and total speed are in the flyout header line, so they are not repeated here.
 *
 * @example
 * ```tsx
 * <TransferGlance data={data} />
 * ```
 */
export default function TransferGlance({ data }: TransferGlanceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const transfers = data.transfers;

	return transfers.length === 0 ? (
		<FlyoutEmpty>{t("sidebar.transfers.none")}</FlyoutEmpty>
	) : (
		<ul className="flex flex-col gap-0.5">
			{transfers.slice(0, 3).map((transfer, i) => (
				<FlyoutRow key={transfer.id} index={i} className="flex flex-col gap-1 rounded-lg px-1.5 py-1.5">
					<div className="flex items-baseline justify-between gap-2">
						<span className="truncate text-[12.5px] font-medium">{splitTransferTitle(transfer.title).name}</span>
						<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
							{transfer.state === "downloading" ? formatSpeed(transfer.bps) : transferStateLabel(transfer.state, t)}
						</span>
					</div>
					<div className="h-0.75 overflow-hidden rounded-full bg-foreground/10">
						<div
							className={transfer.state === "downloading" ? "h-full rounded-full bg-primary" : "h-full rounded-full bg-foreground/30"}
							style={{ width: `${String(transfer.pct)}%` }}
						/>
					</div>
				</FlyoutRow>
			))}
		</ul>
	);
}
