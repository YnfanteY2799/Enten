import type { ScheduleNow } from "@/utils/functions/schedule.ts";
import type { SidebarData, SidebarItemDef } from "@/types/nav.ts";
import type { SourceHealth } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** One chip in a flyout list: a source, a tracker. */
export const FLYOUT_CHIP = "inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-foreground/[0.04] px-2 py-0.5 text-[11.5px] font-medium";

/** Kanji accent for a flyout header (and its watermark). Connection rows carry their own `hint`, which wins. */
export function flyoutKanji(item: SidebarItemDef): string | undefined {
	return item.hint ?? item.kanji;
}

/** The one line under a flyout title: the slot's live state when it has one, else what the page is for. */
export function flyoutLine(item: SidebarItemDef, data: SidebarData, schedule: ScheduleNow, t: IntlState["t"]): string {
	return item.flyout?.line?.(data, schedule, t) ?? item.description ?? t("sidebar.open", { name: item.label });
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
export function sourceHealthLabel(source: SourceHealth, t: IntlState["t"]): string {
	switch (source.health) {
		case "ok":
			return `${String(source.latency)} ms`;
		case "slow":
			return t("sidebar.sources.slow");
		default:
			return t("sidebar.sources.failing");
	}
}
