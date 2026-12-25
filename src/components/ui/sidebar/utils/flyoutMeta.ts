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
export function flyoutLine(item: SidebarItemDef, data: SidebarData, t: IntlState["t"]): string {
	return item.flyout?.line?.(data, t) ?? item.description ?? t("sidebar.open", { name: item.label });
}

/** Health dot colour for a source row or chip; grey while it rests or was never checked. */
export function healthDotClass({ health, latency, resting }: SourceHealth): string {
	if (resting) return "bg-foreground/20";
	switch (health) {
		case "failing":
			return "bg-red-500 shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-red-500)_22%,transparent)]";
		case "slow":
			return "bg-amber-500";
		default:
			return latency === null ? "bg-foreground/35" : "bg-emerald-500";
	}
}

/** Right-hand label on a source row: its typical answer when healthy, else what is up with it. */
export function sourceHealthLabel({ health, latency, resting }: SourceHealth, t: IntlState["t"]): string {
	if (resting) return t("sidebar.sources.resting");
	if (health !== "ok") return t(health === "slow" ? "sidebar.sources.slow" : "sidebar.sources.failing");
	return latency === null ? t("sidebar.sources.unchecked") : `${String(Math.round(latency))} ms`;
}
