import { formatSpeed, transferTotals } from "./transferFormat.ts";
import { effectiveSpeed, type ScheduleNow } from "./schedule.ts";

import type { SidebarData, SidebarItemDef, SourceHealth, Transfer } from "./types.ts";

const PLURAL = new Intl.PluralRules("en");

/** Section kanji from RC-12's page headings. Connection rows carry their own `hint`, which wins. */
const KANJI: Readonly<Record<string, string>> = {
	home: "家",
	search: "探す",
	library: "書庫",
	downloads: "転送",
	"transfer-detail": "転送",
	following: "追跡",
	calendar: "暦",
	history: "履歴",
	stats: "記録",
	foryou: "推薦",
	music: "音楽",
	sources: "源",
	sync: "同期",
	import: "移入",
	devices: "端末",
};

function plural(n: number, one: string, many: string): string {
	return `${String(n)} ${PLURAL.select(n) === "one" ? one : many}`;
}

/** Kanji accent for a flyout header (and its watermark). */
export function flyoutKanji(item: SidebarItemDef): string | undefined {
	return item.hint ?? KANJI[item.id];
}

/** "2 downloading · 1 queued · 4.2 MB/s" (the speed after the schedule), or "Queue idle". */
export function transferSummary(transfers: ReadonlyArray<Transfer>, schedule: ScheduleNow): string {
	const totals = transferTotals(transfers);
	const parts: Array<string> = [];
	if (totals.active > 0) parts.push(`${String(totals.active)} downloading`);
	if (totals.queued > 0) parts.push(`${String(totals.queued)} queued`);
	if (totals.paused > 0) parts.push(`${String(totals.paused)} paused`);
	if (parts.length === 0) return transfers.length === 0 ? "Nothing in the queue" : "Queue idle";
	if (totals.active > 0) parts.push(formatSpeed(effectiveSpeed(totals.speed, schedule)));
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

/**
 * The one line under a flyout title: live state when the section has data, else what the page is for.
 * ponytail: plain switch on the item id; a registry would be one more file to read for nine strings.
 */
export function flyoutLine(item: SidebarItemDef, data: SidebarData, schedule: ScheduleNow): string {
	switch (item.flyout) {
		case "downloads":
		case "transfer-detail":
			return transferSummary(data.transfers, schedule);
		case "search": {
			if (data.sources.length === 0) return "Add a source under Sources to start searching.";
			const failing = data.sources.filter((source) => source.health === "failing").length;
			return `Searches ${plural(data.sources.length, "source", "sources")}${failing > 0 ? ` · ${String(failing)} failing` : ""}`;
		}
		case "library":
			return data.library.length > 0 ? `${String(data.library.length)} in progress` : "Everything you save lands here.";
		case "following": {
			const fresh = data.following.filter((entry) => entry.isNew).length;
			if (fresh > 0) return `${String(fresh)} new this week`;
			return data.following.length > 0 ? `Following ${plural(data.following.length, "series", "series")}` : "Follow a series to see new episodes here.";
		}
		case "sources":
			return sourceSummary(data.sources);
		case "sync":
			return data.sync.connected.length > 0 ? `Tracking on ${data.sync.connected.join(" · ")}` : "No tracker connected yet.";
		default:
			return item.description ?? `Open ${item.label}.`;
	}
}

/** Health dot colour for a source row or chip. */
export function healthDotClass(health: SourceHealth["health"]): string {
	switch (health) {
		case "failing":
			return "bg-red-500 shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-red-500)_22%,transparent)]";
		case "slow":
			return "bg-amber-500";
		default:
			return "bg-emerald-500";
	}
}

/** Right-hand label on a source row: latency when healthy, else the problem. */
export function sourceHealthLabel(source: SourceHealth): string {
	switch (source.health) {
		case "ok":
			return `${String(source.latency)} ms`;
		case "slow":
			return "Slow";
		default:
			return "Failing";
	}
}
