import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { SHELF_TABS, type ShelfTab } from "../utils/shelf.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ShelfTabsProps = {
	mode: Mode;
	tab: ShelfTab;
	tabs?: ReadonlyArray<ShelfTab>;
	counts: Record<ShelfTab, number>;
	onTab: (tab: ShelfTab) => void;
	/** Beside the tabs. */
	filters?: ReactNode;
	/** On the right of the bar: sort, layout, card style. */
	tools: ReactNode;
	/** The shelf. */
	children: ReactNode;
};

/**
 * The bar over the shelf, with the shelf under it: tabs with their counts, and what the design adds on the right. The bar stays at the
 * top while the shelf scrolls.
 *
 * @example
 * ```tsx
 * <ShelfTabs mode="anime" tab={tab} counts={counts} onTab={setTab} tools={<Segmented … />}><ShelfGrid … /></ShelfTabs>
 * ```
 */
export default function ShelfTabs({ mode, tab, tabs = SHELF_TABS, counts, onTab, filters, tools, children }: ShelfTabsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Tabs lazy size="sm" value={tab} variant="underline" onValueChange={(next): void => onTab(tabs.find((one) => one === next) ?? tab)}>
			<div
				data-lib-toolbar
				className="sticky top-2 z-30 -mx-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[22px] border border-border/60 bg-background/90 px-3 py-2 backdrop-blur-md max-lg:static"
			>
				<Tabs.List overflow aria-label={t("library.tabs")} className="gap-1 border-b-0">
					{tabs.map((value) => (
						<Tabs.Trigger
							key={value}
							value={value}
							indicatorClassName="h-[3px] rounded-full bg-primary"
							className="px-3 py-1.5 text-[14px] font-medium aria-selected:font-semibold"
						>
							{t(`library.tab.${value}`, { mode })}
							<span className="ms-1.5 text-[12px] tabular-nums opacity-75">{counts[value]}</span>
						</Tabs.Trigger>
					))}
				</Tabs.List>
				{filters}
				<div className="ml-auto flex flex-wrap items-center gap-2">{tools}</div>
			</div>
			<Tabs.Content tabStop={false} value={tab}>
				{children}
			</Tabs.Content>
		</Tabs>
	);
}
