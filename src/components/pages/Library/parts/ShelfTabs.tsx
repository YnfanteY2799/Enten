import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import NewCategory from "./categories/NewCategory.tsx";
import MoreTabs from "./categories/MoreTabs.tsx";
import TabGlyph from "./categories/TabGlyph.tsx";
import useStuck from "../utils/useStuck.ts";
import { cn } from "@/utils/functions/helpers.ts";

import { useRef, type ReactNode } from "react";

/** One of the shelves on the bar: `value` is its place in the address. `own`: the user's, filled by a filter. */
export type TabEntry = { value: string; label: string; count: number; kind: "fixed" | "category" | "own" };

type ShelfTabsProps = {
	tabs: ReadonlyArray<TabEntry>;
	tab: string;
	onTab: (tab: string) => void;
	/** Makes a category. It answers with why it could not. `null`: there is no room for one more. */
	onNewCategory: ((name: string) => Promise<string | null>) | null;
	/** The filter. */
	drawers: ReactNode;
	/** The shelf. */
	children: ReactNode;
};

/**
 * The bar over the shelf (D-80, D-82): the filter, and under it the shelves as quiet tabs with their counts, *More* for the
 * ones that do not fit, and *New category* (D-88). It stays at the top while the shelf
 * scrolls, and gets lower there.
 *
 * Trap: what the bar gets lower by is a margin under it then, so the shelf does not jump.
 *
 * @example
 * ```tsx
 * <ShelfTabs tabs={tabs} tab="all" onTab={setTab} onNewCategory={create} drawers={<DrawerStrip … />}><ShelfGrid … /></ShelfTabs>
 * ```
 */
export default function ShelfTabs({ tabs, tab, onTab, onNewCategory, drawers, children }: ShelfTabsProps): ReactNode {
	// Refs
	const rowRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const { ref, stuck } = useStuck();

	return (
		<Tabs lazy value={tab} variant="underline" onValueChange={onTab}>
			<div ref={ref} aria-hidden className="h-px" />
			<div
				data-lib-toolbar
				data-stuck={stuck}
				className={cn(
					"sticky top-0 z-30 -mx-10 border-b px-10 max-lg:static max-md:-mx-4 max-md:px-4 2xl:-mx-14 2xl:px-14",
					stuck ? "border-border/70 bg-background pt-2.5 lg:mb-2.5" : "border-transparent pt-5",
				)}
			>
				{drawers}
				<div className="mt-3 flex items-center gap-1">
					<div ref={rowRef} className="min-w-0">
						<Tabs.List overflow aria-label={t("library.tabs")} className="scrollbar-none gap-1 border-b-0 [&::-webkit-scrollbar]:hidden">
							{tabs.map(({ value, label, count, kind }) => (
								<Tabs.Trigger
									key={value}
									value={value}
									indicatorClassName="h-[3px] rounded-full bg-primary"
									className="rounded-full px-3 py-1.5 text-[14px] font-medium aria-selected:font-semibold"
								>
									{kind !== "fixed" && (
										<span className="me-1.5">
											<TabGlyph kind={kind} />
										</span>
									)}
									<span className="max-w-56 truncate">{label}</span>
									<span className="ms-1.5 text-[12px] font-medium text-muted-foreground tabular-nums">{count}</span>
								</Tabs.Trigger>
							))}
						</Tabs.List>
					</div>
					<MoreTabs rowRef={rowRef} tabs={tabs} onTab={onTab} />
					{onNewCategory && <NewCategory first={!tabs.some(({ kind }) => kind === "category")} onCreate={onNewCategory} />}
				</div>
			</div>
			<Tabs.Content tabStop={false} value={tab} className="mt-0">
				{children}
			</Tabs.Content>
		</Tabs>
	);
}
