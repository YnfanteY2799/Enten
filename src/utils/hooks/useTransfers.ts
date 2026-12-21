import { directTransfers, startTransfersSync, toTransfers, useTransfersStore } from "@/stores/transfersStore.ts";
import { useEffect, useMemo } from "react";

import type { SidebarData } from "@/types/nav.ts";

/**
 * Placeholder rail-preview data for the shell (following, library, sources, sync).
 *
 * Swap the body for Tauri IPC (source health, sync status) when those commands exist.
 * Transfers are not part of it any more: they come from the engine (`transfersStore`).
 */
const PLACEHOLDER: Omit<SidebarData, "transfers"> = {
	following: [
		{ id: "f1", title: "Frieren: Beyond Journey's End", meta: "S2E04", isNew: true },
		{ id: "f2", title: "Dandadan", meta: "S2E01", isNew: true },
		{ id: "f3", title: "Laid-Back Camp", meta: "Up to date" },
	],
	library: [
		{ id: "l1", title: "Monster", progress: "Ch. 42", pct: 38 },
		{ id: "l2", title: "Berserk", progress: "Vol. 12", pct: 61 },
	],
	sources: [
		{ id: "s1", name: "Local feed", health: "ok", latency: 82 },
		{ id: "s2", name: "Folder repo", health: "slow", latency: 640 },
		{ id: "s3", name: "Torznab", health: "ok", latency: 110 },
	],
	sync: { connected: ["AniList"], conflicts: 1, lastSync: "2h ago" },
};

/** Queue and flyout preview data for the sidebar. Transfers follow the engine; the rest is still placeholder. */
export default function useTransfers(): SidebarData {
	// Hooks
	const torrents = useTransfersStore((state) => state.torrents);
	const stats = useTransfersStore((state) => state.stats);
	const direct = useTransfersStore((state) => state.direct);
	const directStats = useTransfersStore((state) => state.directStats);

	// Effects
	useEffect(startTransfersSync, []);

	// Memoized Constants
	const transfers = useMemo(() => [...toTransfers(torrents, stats), ...directTransfers(direct, directStats)], [torrents, stats, direct, directStats]);

	return useMemo(() => ({ ...PLACEHOLDER, transfers }), [transfers]);
}
