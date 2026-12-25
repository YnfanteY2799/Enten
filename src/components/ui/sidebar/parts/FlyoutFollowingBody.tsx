import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { ReactNode } from "react";

const ROW = "flex items-center gap-2.5 rounded-lg px-1.5 py-1.5";

/** Followed series list for the following flyout. */
export default function FlyoutFollowingBody({ data }: { data: SidebarData }): ReactNode {
	// Hooks
	const t = useT();

	if (data.following.length === 0) return <FlyoutEmpty>{t("sidebar.following.empty")}</FlyoutEmpty>;

	return (
		<ul className="flex flex-col">
			{data.following.slice(0, 5).map((series, i) => (
				<FlyoutRow key={series.id} index={i} className={ROW}>
					<span className={cn("size-1.5 shrink-0 rounded-full", series.isNew ? "bg-primary" : "bg-foreground/15")} />
					<span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{series.title}</span>
					<span className={cn("shrink-0 text-[11px]", series.isNew ? "font-semibold text-primary" : "text-muted-foreground")}>{series.meta}</span>
				</FlyoutRow>
			))}
		</ul>
	);
}
