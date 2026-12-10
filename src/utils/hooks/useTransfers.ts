import type { SidebarData } from "@/components/ui/sidebar/utils/utils.ts";

/**
 * Placeholder queue + rail-preview data for the shell.
 *
 * Swap the body for Tauri IPC (`downloads.list`, source health, sync status)
 * when those commands exist. The returned object is stable; do not mutate it.
 */
const PLACEHOLDER: SidebarData = {
	transfers: [
		{ id: "t1", title: "Frieren — S2E04", label: "340 MB of 1.2 GB", pct: 28, speed: 4.2, state: "downloading" },
		{ id: "t2", title: "Dandadan — S2E01", label: "Queued", pct: 0, speed: 0, state: "queued" },
	],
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

/** Queue and flyout preview data for the sidebar. Replace with IPC later. */
export default function useTransfers(): SidebarData {
	return PLACEHOLDER;
}
