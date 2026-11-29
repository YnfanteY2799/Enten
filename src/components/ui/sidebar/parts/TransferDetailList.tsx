import { formatSpeed, splitTransferTitle, transferEta, transferStateLabel, transferTotals } from "../utils/transferFormat.ts";

import type { Transfer } from "../utils/types.ts";
import type { ReactNode } from "react";

type TransferDetailListProps = { transfers: Array<Transfer>; showTotals?: boolean };

function TransferDetailRow({ transfer }: { transfer: Transfer }): ReactNode {
	// Constants
	const { name, episode } = splitTransferTitle(transfer.title);
	const eta = transferEta(transfer);
	const bits: Array<string> = [];
	if (transfer.state === "downloading") bits.push(`↓ ${formatSpeed(transfer.speed)}`);
	if (eta) bits.push(`ETA ${eta}`);
	bits.push(transferStateLabel(transfer.state));

	return (
		<li className="flex flex-col gap-1 px-1">
			<div className="flex items-baseline justify-between gap-2">
				<span className="truncate text-[12.5px] font-medium">{name}</span>
				{episode && <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{episode}</span>}
			</div>
			<div className="flex items-center gap-2">
				<div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
					<div className="h-full rounded-full bg-primary" style={{ width: `${String(transfer.pct)}%` }} />
				</div>
				<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{`${String(Math.round(transfer.pct))}%`}</span>
			</div>
			{transfer.label !== transferStateLabel(transfer.state) && transfer.label !== "Queued" && (
				<p className="text-[11px] text-muted-foreground">{transfer.label}</p>
			)}
			<p className="text-[11px] text-muted-foreground">{bits.join(" · ")}</p>
		</li>
	);
}

/**
 * Per-transfer detail list: title, episode, percent, size, speed, ETA and state.
 * Peers, seeds, upload and queue position are omitted — the live data does not have them.
 */
export default function TransferDetailList({ transfers, showTotals = true }: TransferDetailListProps): ReactNode {
	// Constants
	const totals = transferTotals(transfers);
	const parts: Array<string> = [formatSpeed(totals.speed)];
	if (totals.active > 0) parts.push(`${String(totals.active)} downloading`);
	if (totals.queued > 0) parts.push(`${String(totals.queued)} queued`);
	if (totals.paused > 0) parts.push(`${String(totals.paused)} paused`);
	if (parts.length === 1 && totals.active === 0) parts[0] = "Queue idle";

	if (transfers.length === 0) {
		return <p className="px-1 py-2 text-[12.5px] text-muted-foreground">Nothing in the queue.</p>;
	}

	return (
		<div className="flex flex-col gap-3">
			{showTotals && <p className="px-1 text-[11.5px] text-muted-foreground">{parts.join(" · ")}</p>}
			<ul className="flex flex-col gap-3">
				{transfers.map((transfer) => (
					<TransferDetailRow key={transfer.id} transfer={transfer} />
				))}
			</ul>
		</div>
	);
}
