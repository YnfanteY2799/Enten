import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { ReactNode } from "react";

/** Library progress rows for the library flyout. */
export default function FlyoutLibraryBody({ data }: { data: SidebarData }): ReactNode {
	// Hooks
	const t = useT();

	if (data.library.length === 0) return <FlyoutEmpty>{t("sidebar.library.empty")}</FlyoutEmpty>;

	return (
		<ul className="flex flex-col gap-0.5">
			{data.library.slice(0, 4).map((series, i) => (
				<FlyoutRow key={series.id} index={i} className="rounded-lg px-1.5 py-1.5">
					<div className="flex items-baseline justify-between gap-2">
						<span className="truncate text-[12.5px] font-medium">{series.title}</span>
						<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{series.progress}</span>
					</div>
					<div className="mt-1.5 h-0.75 overflow-hidden rounded-full bg-foreground/10">
						<div className="h-full rounded-full bg-primary" style={{ width: `${String(series.pct)}%` }} />
					</div>
				</FlyoutRow>
			))}
		</ul>
	);
}
