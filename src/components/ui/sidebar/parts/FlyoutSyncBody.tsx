import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "../utils/types.ts";
import type { ReactNode } from "react";

const PLURAL = new Intl.PluralRules("en");
const CHIP = "inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-foreground/[0.04] px-2 py-0.5 text-[11.5px] font-medium";

/** Connected trackers and conflict count for the sync flyout. */
export default function FlyoutSyncBody({ data }: { data: SidebarData }): ReactNode {
	// Constants
	const { connected, conflicts, lastSync } = data.sync;

	if (connected.length === 0) return <FlyoutEmpty>No tracker connected yet. Connect one under Sync.</FlyoutEmpty>;

	return (
		<div className="flex flex-col gap-2 px-1 py-0.5">
			<ul className="flex flex-wrap gap-1.5">
				{connected.map((tracker, i) => (
					<FlyoutRow key={tracker} index={i} className={CHIP}>
						<span className="size-1.5 rounded-full bg-emerald-500" />
						{tracker}
					</FlyoutRow>
				))}
			</ul>
			{lastSync !== undefined && (
				<FlyoutRow as="div" index={connected.length} className="text-[11.5px] text-muted-foreground">
					Synced {lastSync}
				</FlyoutRow>
			)}
			{conflicts > 0 && (
				<FlyoutRow as="div" index={connected.length + 1} className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
					{conflicts} {PLURAL.select(conflicts) === "one" ? "conflict" : "conflicts"} waiting
				</FlyoutRow>
			)}
		</div>
	);
}
