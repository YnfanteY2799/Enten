import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { ArrowDownLeftIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { formatSpeedBps } from "../utils/index.ts";
import DetailEmpty from "./DetailEmpty.tsx";

import type { PeerRow } from "../utils/useTorrentDetails.ts";
import type { ReactNode } from "react";

type DetailPeersProps = { peers: ReadonlyArray<PeerRow> /** Connected right now, also the ones not listed. */; connected: number };

const HEAD = "px-2 pb-2 text-end font-medium";
const NUMBER = "relative px-2 py-2.5 text-end whitespace-nowrap";

/** A speed worth reading: under 1 KiB/s it is only the two programs keeping in touch. */
function speedText(bps: number): string {
	return bps < 1024 ? "–" : formatSpeedBps(bps);
}

/**
 * Who the pieces come from and go to, the fastest first.
 *
 * Trap: the engine does not say how much of the torrent a peer has. What it did send us is here instead.
 *
 * @example
 * ```tsx
 * <DetailPeers peers={details.peers} connected={stats.peers} />
 * ```
 */
export default function DetailPeers({ peers, connected }: DetailPeersProps): ReactNode {
	// Hooks
	const t = useT();

	if (peers.length === 0) return <DetailEmpty>{t("downloads.peers.none")}</DetailEmpty>;

	// Constants
	const fastest = Math.max(1, ...peers.map((peer) => peer.downBps));

	return (
		<div className="flex flex-col gap-3">
			<div className="overflow-x-auto rounded-2xl border border-border/70 bg-card/60 px-2 pt-3 pb-1">
				<table className="w-full border-collapse text-[12.5px] tabular-nums">
					<thead className="text-[12px] text-muted-foreground">
						<tr>
							<th className="px-2 pb-2 text-start font-medium">{t("downloads.peers.peer")}</th>
							<th className={HEAD}>{t("downloads.peers.down")}</th>
							<th className={HEAD}>{t("downloads.peers.up")}</th>
							<th className={HEAD}>{t("downloads.peers.received")}</th>
						</tr>
					</thead>
					<tbody>
						{peers.map((peer) => (
							<tr key={peer.address} className="border-t border-border/50">
								<td className="max-w-0 min-w-44 px-2 py-2.5">
									<p className="truncate font-medium">{peer.client ?? t("downloads.peers.unknown")}</p>
									<p className="flex items-center gap-1 font-mono text-[11.5px] text-muted-foreground">
										<span className="truncate">{peer.address}</span>
										{peer.incoming && <ArrowDownLeftIcon role="img" aria-label={t("downloads.peers.incoming")} className="size-3 shrink-0" />}
									</p>
								</td>
								<td className={NUMBER}>
									{/* The share of the fastest one, so you see at a glance who carries the download. */}
									<span
										aria-hidden
										className="absolute end-2 bottom-1.5 h-0.5 rounded-full bg-primary/70"
										style={{ width: `${(peer.downBps / fastest) * 70}%` }}
									/>
									{speedText(peer.downBps)}
								</td>
								<td className={NUMBER}>{speedText(peer.upBps)}</td>
								<td className={NUMBER}>{peer.downBytes > 0 ? formatSizeBytes(peer.downBytes) : "–"}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{connected > peers.length && (
				<p className="px-1 text-[12.5px] text-muted-foreground">{t("downloads.peers.more", { n: peers.length, total: connected })}</p>
			)}
		</div>
	);
}
