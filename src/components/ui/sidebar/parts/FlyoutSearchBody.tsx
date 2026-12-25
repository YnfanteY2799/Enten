import { FLYOUT_CHIP, healthDotClass } from "../utils/flyoutMeta.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { ReactNode } from "react";

/** Source chips for the search flyout. */
export default function FlyoutSearchBody({ data }: { data: SidebarData }): ReactNode {
	// Hooks
	const t = useT();

	if (data.sources.length === 0) return <FlyoutEmpty>{t("sidebar.search.empty")}</FlyoutEmpty>;

	return (
		<ul className="flex flex-wrap gap-1.5 px-1 py-0.5">
			{data.sources.map((source, i) => (
				<FlyoutRow key={source.id} index={i} className={FLYOUT_CHIP}>
					<span className={cn("size-1.5 rounded-full", healthDotClass(source.health))} />
					{source.name}
				</FlyoutRow>
			))}
		</ul>
	);
}
