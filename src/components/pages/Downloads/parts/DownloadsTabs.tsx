import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { DOWNLOADS_TABS, type DownloadsTab } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type DownloadsTabsProps = {
	tab: DownloadsTab;
	counts: Record<DownloadsTab, number>;
	onTabChange: (tab: DownloadsTab) => void;
	children: ReactNode;
};

const TRIGGER_CLASS = "rounded-full px-3 py-1.5 text-[13.5px] font-medium aria-selected:font-semibold";

function Count({ value }: { value: number }): ReactNode {
	return <span className="ms-0.5 text-[11.5px] tabular-nums opacity-70">{value}</span>;
}

/**
 * Quiet state tabs with counts.
 *
 * @example
 * ```tsx
 * <DownloadsTabs tab={tab} counts={counts} onTabChange={setTab}>{list}</DownloadsTabs>
 * ```
 */
export default function DownloadsTabs({ tab, counts, onTabChange, children }: DownloadsTabsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Tabs
			lazy
			variant="underline"
			size="sm"
			value={tab}
			onValueChange={(next): void => {
				const match = DOWNLOADS_TABS.find((item) => item === next);
				onTabChange(match ?? "all");
			}}
		>
			<Tabs.List aria-label={t("downloads.title")} className="gap-1 border-b-0">
				{DOWNLOADS_TABS.map((value) => (
					<Tabs.Trigger key={value} value={value} indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
						{t(`downloads.tab.${value}`)}
						{value !== "all" && <Count value={counts[value]} />}
					</Tabs.Trigger>
				))}
			</Tabs.List>
			<Tabs.Content value={tab}>{children}</Tabs.Content>
		</Tabs>
	);
}
