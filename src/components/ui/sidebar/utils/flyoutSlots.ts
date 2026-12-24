import { formatSpeed } from "@/utils/functions/helpers.ts";
import { transferTotals } from "./transferFormat.ts";
import { effectiveSpeed, type ScheduleNow } from "@/utils/functions/schedule.ts";

import type { FlyoutSlot, SidebarData } from "@/types/nav.ts";
import type { SourceHealth, Transfer } from "@/types/common.ts";

const PLURAL = new Intl.PluralRules("en");

function plural(n: number, one: string, many: string): string {
	return `${String(n)} ${PLURAL.select(n) === "one" ? one : many}`;
}

/** "2 downloading · 1 queued · 4.2 MB/s" (the speed after the schedule), or "Queue idle". */
function transferSummary(transfers: ReadonlyArray<Transfer>, schedule: ScheduleNow): string {
	const totals = transferTotals(transfers);
	const parts: Array<string> = [];
	if (totals.active > 0) parts.push(`${String(totals.active)} downloading`);
	if (totals.queued > 0) parts.push(`${String(totals.queued)} queued`);
	if (totals.paused > 0) parts.push(`${String(totals.paused)} paused`);
	if (parts.length === 0) return transfers.length === 0 ? "Nothing in the queue" : "Queue idle";
	if (totals.active > 0) parts.push(formatSpeed(effectiveSpeed(totals.bps, schedule)));
	return parts.join(" · ");
}

function sourceSummary(sources: ReadonlyArray<SourceHealth>): string {
	if (sources.length === 0) return "No sources yet";
	const failing = sources.filter((source) => source.health === "failing").length;
	const slow = sources.filter((source) => source.health === "slow").length;
	const parts: Array<string> = [];
	if (failing > 0) parts.push(`${String(failing)} failing`);
	if (slow > 0) parts.push(`${String(slow)} slow`);
	return parts.length > 0
		? `${plural(sources.length, "source", "sources")} · ${parts.join(" · ")}`
		: `${plural(sources.length, "source", "sources")} · all healthy`;
}

function searchLine(data: SidebarData): string {
	if (data.sources.length === 0) return "Add a source under Sources to start searching.";
	const failing = data.sources.filter((source) => source.health === "failing").length;
	return `Searches ${plural(data.sources.length, "source", "sources")}${failing > 0 ? ` · ${String(failing)} failing` : ""}`;
}

function followingLine(data: SidebarData): string {
	const fresh = data.following.filter((entry) => entry.isNew).length;
	if (fresh > 0) return `${String(fresh)} new this week`;
	return data.following.length > 0 ? `Following ${plural(data.following.length, "series", "series")}` : "Follow a series to see new episodes here.";
}

/**
 * The built-in rail flyout bodies. Put one on a nav item's `flyout` to give it that card.
 * A new section brings its own slot next to its nav item instead of editing the sidebar:
 * `{ load: () => import("./MyBody.tsx"), line: (data) => "…" }`.
 *
 * Trap: keep `load` a dynamic import so the body stays out of the main chunk; the rail preloads it.
 */
export const FLYOUT_SLOTS = {
	search: { load: () => import("../parts/FlyoutSearchBody.tsx"), line: searchLine },
	library: {
		load: () => import("../parts/FlyoutLibraryBody.tsx"),
		line: (data: SidebarData): string => (data.library.length > 0 ? `${String(data.library.length)} in progress` : "Everything you save lands here."),
	},
	downloads: {
		load: () => import("../parts/TransferGlance.tsx"),
		line: (data: SidebarData, schedule: ScheduleNow): string => transferSummary(data.transfers, schedule),
		schedule: true,
	},
	following: { load: () => import("../parts/FlyoutFollowingBody.tsx"), line: followingLine },
	sources: { load: () => import("../parts/FlyoutSourcesBody.tsx"), line: (data: SidebarData): string => sourceSummary(data.sources) },
	sync: {
		load: () => import("../parts/FlyoutSyncBody.tsx"),
		line: (data: SidebarData): string => (data.sync.connected.length > 0 ? `Tracking on ${data.sync.connected.join(" · ")}` : "No tracker connected yet."),
	},
} satisfies Record<string, FlyoutSlot>;

/** The wide transfer list the footer readout opens. Not a nav item, so it lives here. */
export const TRANSFER_DETAIL_SLOT: FlyoutSlot = {
	load: () => import("../parts/TransferDetailList.tsx"),
	line: (data: SidebarData, schedule: ScheduleNow): string => transferSummary(data.transfers, schedule),
	schedule: true,
	wide: true,
};
