import { FLYOUT_CHIP } from "../utils/flyoutMeta.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "@/types/nav.ts";
import type { ReactNode } from "react";

/** Connected trackers and conflict count for the sync flyout. */
export default function FlyoutSyncBody({ data }: { data: SidebarData }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { connected, conflicts, lastSync } = data.sync;

	if (connected.length === 0) return <FlyoutEmpty>{t("sidebar.sync.empty")}</FlyoutEmpty>;

	return (
		<div className="flex flex-col gap-2 px-1 py-0.5">
			<ul className="flex flex-wrap gap-1.5">
				{connected.map((tracker, i) => (
					<FlyoutRow key={tracker} index={i} className={FLYOUT_CHIP}>
						<span className="size-1.5 rounded-full bg-emerald-500" />
						{tracker}
					</FlyoutRow>
				))}
			</ul>
			{lastSync !== undefined && (
				<FlyoutRow as="div" index={connected.length} className="text-[11.5px] text-muted-foreground">
					{t("sidebar.sync.last", { when: lastSync })}
				</FlyoutRow>
			)}
			{conflicts > 0 && (
				<FlyoutRow as="div" index={connected.length + 1} className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
					{t("sidebar.sync.conflicts", { count: conflicts })}
				</FlyoutRow>
			)}
		</div>
	);
}
