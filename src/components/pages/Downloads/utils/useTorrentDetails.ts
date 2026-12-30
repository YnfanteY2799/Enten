import { torrentDetails, type PeerInfo, type TorrentDetails } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";

/** A peer with its speed, measured between two answers of the engine. */
export type PeerRow = PeerInfo & { downBps: number; upBps: number };

export type DetailFeed = Omit<TorrentDetails, "peers"> & { peers: Array<PeerRow> };

type Sample = { id: number; at: number; peers: Map<string, PeerRow> };

/** Half the old speed and half the new one: raw numbers of one second jump around too much to read. */
function speedOf(bytes: number, bytesBefore: number, bpsBefore: number, secs: number): number {
	return (bpsBefore + Math.max(0, bytes - bytesBefore) / secs) / 2;
}

/** The engine only counts bytes per peer, so a speed is what came in since the last time we asked. */
function measurePeers(peers: ReadonlyArray<PeerInfo>, before: Sample | null, at: number): Array<PeerRow> {
	const secs = before === null ? 0 : (at - before.at) / 1000;
	const rows = peers.map((peer): PeerRow => {
		const last = before?.peers.get(peer.address);
		if (last === undefined || secs <= 0) return { ...peer, downBps: 0, upBps: 0 };
		return {
			...peer,
			downBps: speedOf(peer.downBytes, last.downBytes, last.downBps, secs),
			upBps: speedOf(peer.upBytes, last.upBytes, last.upBps, secs),
		};
	});
	return rows.sort((a, b) => b.downBps + b.upBps - (a.downBps + a.upBps) || b.downBytes - a.downBytes);
}

/**
 * Pieces, peers and trackers of one torrent, asked for once a second while `id` is set.
 *
 * Trap: `undefined` until the first answer, and always in the browser preview, where there is no engine.
 *
 * @example
 * ```ts
 * const details = useTorrentDetails(torrent?.id ?? null);
 * ```
 */
export default function useTorrentDetails(id: number | null): DetailFeed | undefined {
	// Refs
	const lastRef = useRef<Sample | null>(null);

	// Hooks
	const { data, refetch } = useQuery({
		gcTime: 0,
		refetchInterval: 1000,
		queryKey: ["torrent-details", id],
		enabled: id !== null && isTauriRuntime(),
		queryFn: async (): Promise<DetailFeed | null> => {
			if (id === null) return null;
			const details = await torrentDetails(id);
			const at = performance.now();
			const peers = measurePeers(details.peers, lastRef.current?.id === id ? lastRef.current : null, at);
			lastRef.current = { id, at, peers: new Map(peers.map((peer) => [peer.address, peer])) };
			return { ...details, peers };
		},
	});

	// The files that are here change with its state, and the list of torrents is read again right then too.
	useTauriEvent("enten:torrent-event", () => {
		if (id !== null) void refetch();
	});

	return data ?? undefined;
}
