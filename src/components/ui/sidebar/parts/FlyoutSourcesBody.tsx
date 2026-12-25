import { healthDotClass, sourceHealthLabel } from "../utils/flyoutMeta.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { SourceHealth } from "@/types/common.ts";
import type { ReactNode } from "react";

const ROW = "flex items-center gap-2.5 rounded-lg px-1.5 py-1.5";

function sourceHealthClass(health: SourceHealth["health"]): string {
	switch (health) {
		case "failing":
			return "font-semibold text-red-600 dark:text-red-400";
		case "slow":
			return "font-semibold text-amber-700 dark:text-amber-300";
		case "ok":
			return "text-muted-foreground";
	}
}

/** Installed source rows for the sources flyout. */
export default function FlyoutSourcesBody({ data }: { data: SidebarData }): ReactNode {
	// Hooks
	const t = useT();

	if (data.sources.length === 0) return <FlyoutEmpty>{t("sidebar.sources.empty")}</FlyoutEmpty>;

	return (
		<ul className="flex flex-col">
			{data.sources.map((source, i) => (
				<FlyoutRow key={source.id} index={i} className={ROW}>
					<span className={cn("size-1.5 shrink-0 rounded-full", healthDotClass(source.health))} />
					<span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{source.name}</span>
					<span className={cn("shrink-0 text-[11px] tabular-nums", sourceHealthClass(source.health))}>{sourceHealthLabel(source, t)}</span>
				</FlyoutRow>
			))}
		</ul>
	);
}
