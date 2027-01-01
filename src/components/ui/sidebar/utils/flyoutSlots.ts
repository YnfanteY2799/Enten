import { formatSpeed } from "@/utils/functions/helpers.ts";
import { transferTotals } from "./transferFormat.ts";

import type { FlyoutData, FlyoutSlot, SidebarData } from "@/types/nav.ts";
import type { SourceHealth, Transfer } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type Translate = IntlState["t"];

/** "2 downloading · 1 queued · 4.2 MB/s", or "Queue idle". */
function transferSummary(transfers: ReadonlyArray<Transfer>, t: Translate): string {
	const totals = transferTotals(transfers);
	const parts: Array<string> = [];
	if (totals.active > 0) parts.push(t("sidebar.transfers.active", { count: totals.active }));
	if (totals.queued > 0) parts.push(t("sidebar.transfers.queued", { count: totals.queued }));
	if (totals.paused > 0) parts.push(t("sidebar.transfers.paused", { count: totals.paused }));
	if (parts.length === 0) return t(transfers.length === 0 ? "sidebar.transfers.none" : "sidebar.transfers.idle");
	if (totals.active > 0) parts.push(formatSpeed(totals.bps));
	return parts.join(" · ");
}

/** "5 sources · 1 slow · 1 resting". "All healthy" waits until every source in use has answered a check. */
function sourceSummary(sources: ReadonlyArray<SourceHealth>, t: Translate): string {
	if (sources.length === 0) return t("sidebar.sources.none");
	const awake = sources.filter((source) => !source.resting);
	const failing = awake.filter((source) => source.health === "failing").length;
	const slow = awake.filter((source) => source.health === "slow").length;
	const resting = sources.length - awake.length;
	const parts: Array<string> = [t("sidebar.sources.count", { count: sources.length })];
	if (failing > 0) parts.push(t("sidebar.sources.countFailing", { count: failing }));
	if (slow > 0) parts.push(t("sidebar.sources.countSlow", { count: slow }));
	if (parts.length === 1 && awake.length > 0 && awake.every((source) => source.latency !== null)) parts.push(t("sidebar.sources.healthy"));
	if (resting > 0) parts.push(t("sidebar.sources.countResting", { count: resting }));
	return parts.join(" · ");
}

function searchLine(data: SidebarData, t: Translate): string {
	const awake = data.sources.filter((source) => !source.resting);
	if (awake.length === 0) return t(data.sources.length === 0 ? "sidebar.search.none" : "sidebar.search.resting");
	const failing = awake.filter((source) => source.health === "failing").length;
	const searches = t("sidebar.search.count", { count: awake.length });
	return failing > 0 ? `${searches} · ${t("sidebar.sources.countFailing", { count: failing })}` : searches;
}

function followingLine(data: SidebarData, t: Translate): string {
	const fresh = data.following.filter((entry) => entry.isNew).length;
	if (fresh > 0) return t("sidebar.following.fresh", { count: fresh });
	return data.following.length > 0 ? t("sidebar.following.count", { count: data.following.length }) : t("sidebar.following.none");
}

/**
 * The built-in rail flyout bodies. Put one on a nav item's `flyout` to give it that card.
 * A new section brings its own slot next to its nav item instead of editing the sidebar:
 * `{ load: () => import("./MyBody.tsx"), line: (data, t) => t("…") }`.
 *
 * Trap: keep `load` a dynamic import so the body stays out of the main chunk; the rail preloads it.
 */
export const FLYOUT_SLOTS = {
	search: { load: () => import("../parts/FlyoutSearchBody.tsx"), line: searchLine },
	library: {
		load: () => import("../parts/FlyoutLibraryBody.tsx"),
		line: (data: SidebarData, t: Translate): string =>
			data.library.length > 0 ? t("sidebar.library.count", { count: data.library.length }) : t("sidebar.library.about"),
	},
	downloads: {
		load: () => import("../parts/TransferGlance.tsx"),
		line: (data: FlyoutData, t: Translate): string => transferSummary(data.transfers, t),
		power: true,
	},
	following: { load: () => import("../parts/FlyoutFollowingBody.tsx"), line: followingLine },
	sources: {
		load: () => import("../parts/FlyoutSourcesBody.tsx"),
		line: (data: SidebarData, t: Translate): string => sourceSummary(data.sources, t),
	},
	sync: {
		load: () => import("../parts/FlyoutSyncBody.tsx"),
		line: (data: SidebarData, t: Translate): string =>
			data.sync.connected.length > 0 ? t("sidebar.sync.on", { names: data.sync.connected.join(" · ") }) : t("sidebar.sync.none"),
	},
} satisfies Record<string, FlyoutSlot>;

/** The wide transfer list the footer readout opens. Not a nav item, so it lives here. */
export const TRANSFER_DETAIL_SLOT: FlyoutSlot = {
	load: () => import("../parts/TransferDetailList.tsx"),
	line: (data: FlyoutData, t: Translate): string => transferSummary(data.transfers, t),
	power: true,
	wide: true,
};
