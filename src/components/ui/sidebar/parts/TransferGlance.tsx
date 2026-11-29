import { formatSpeed, splitTransferTitle, transferTotals } from "../utils/transferFormat.ts";

import type { Transfer } from "../utils/types.ts";
import type { ReactNode } from "react";

type TransferGlanceProps = { transfers: Array<Transfer> };

/**
 * Compact Downloads flyout: how many are active, the current title, a thin
 * aggregate bar and speed, plus a hint that G D opens the full page.
 */
export default function TransferGlance({ transfers }: TransferGlanceProps): ReactNode {
	// Constants
	const totals = transferTotals(transfers);
	const current = transfers.find((transfer) => transfer.state === "downloading");
	const title = current ? splitTransferTitle(current.title).name : undefined;
	const parts: Array<string> = [];
	if (totals.active > 0) parts.push(`${String(totals.active)} downloading`);
	if (totals.queued > 0) parts.push(`${String(totals.queued)} queued`);
	if (totals.paused > 0) parts.push(`${String(totals.paused)} paused`);
	const summary = parts.length > 0 ? parts.join(" · ") : "Queue idle";

	return (
		<div className="flex flex-col gap-2 px-1">
			<p className="text-[11.5px] text-muted-foreground">{summary}</p>
			{current && (
				<>
					<p className="truncate text-[12.5px] font-medium">{title}</p>
					<div className="flex items-center gap-2">
						<div className="h-0.5 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
							<div className="h-full rounded-full bg-primary" style={{ width: `${String(totals.pct)}%` }} />
						</div>
						<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{formatSpeed(totals.speed)}</span>
					</div>
				</>
			)}
			<p className="text-[11px] text-muted-foreground">Open Downloads</p>
		</div>
	);
}
