import { formatSpeed, roughEta } from "@/utils/functions/helpers.ts";
import { splitTransferTitle, transferSizeLabel, transferStateLabel } from "../utils/transferFormat.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { Transfer } from "@/types/common.ts";
import type { ReactNode } from "react";

type TransferDetailRowProps = { transfer: Transfer; index: number };

/**
 * One transfer in the Transfers flyout: title, episode, bar, percent, speed, ETA and state.
 *
 * @example
 * ```tsx
 * <TransferDetailRow transfer={transfer} index={0} />
 * ```
 */
export default function TransferDetailRow({ transfer, index }: TransferDetailRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { name, episode } = splitTransferTitle(transfer.title);
	const downloading = transfer.state === "downloading";
	const bits: Array<string> = [];
	if (downloading) bits.push(`↓ ${formatSpeed(transfer.bps)}`);
	if (transfer.etaSecs !== null) bits.push(t("sidebar.transfer.left", { eta: roughEta(transfer.etaSecs) }));
	bits.push(transferStateLabel(transfer.state, t));

	return (
		<FlyoutRow index={index} className="flex flex-col gap-1 rounded-lg px-1.5 py-1.5">
			<div className="flex items-baseline justify-between gap-2">
				<span className="truncate text-[12.5px] font-medium">{name}</span>
				{episode ? <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{episode}</span> : null}
			</div>
			<div className="flex items-center gap-2">
				<div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
					<div
						className={downloading ? "h-full rounded-full bg-primary" : "h-full rounded-full bg-foreground/30"}
						style={{ width: `${String(transfer.pct)}%` }}
					/>
				</div>
				<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{`${String(Math.round(transfer.pct))}%`}</span>
			</div>
			{transfer.state !== "queued" && <p className="text-[11px] text-muted-foreground">{transferSizeLabel(transfer, t)}</p>}
			<p className="text-[11px] text-muted-foreground">{bits.join(" · ")}</p>
		</FlyoutRow>
	);
}
