import { FLYOUT_CHIP, healthDotClass } from "../utils/flyoutMeta.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { ReactNode } from "react";

const SHOWN = 8;

/** The sources Search asks, as chips, in its order. */
export default function FlyoutSearchBody({ data }: { data: SidebarData }): ReactNode {
	// Hooks
	const t = useT();

	if (data.sources.length === 0) return <FlyoutEmpty>{t("sidebar.search.empty")}</FlyoutEmpty>;

	// Constants
	const asked = data.sources.filter((source) => !source.resting);

	return (
		<ul className="flex flex-wrap gap-1.5 px-1 py-0.5">
			{asked.slice(0, SHOWN).map((source, i) => (
				<FlyoutRow key={source.id} index={i} className={FLYOUT_CHIP}>
					<span className={cn("size-1.5 rounded-full", healthDotClass(source))} />
					{source.name}
				</FlyoutRow>
			))}
			{asked.length > SHOWN && (
				<FlyoutRow index={SHOWN} className={cn(FLYOUT_CHIP, "text-muted-foreground")}>
					{`+${String(asked.length - SHOWN)}`}
				</FlyoutRow>
			)}
		</ul>
	);
}
