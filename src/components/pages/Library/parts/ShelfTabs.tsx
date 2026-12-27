import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BookmarkSimpleIcon } from "@phosphor-icons/react";
import useStuck from "../utils/useStuck.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { m, type Transition } from "motion/react";

import type { DrawerKey } from "../utils/filter.ts";
import type { ReactNode } from "react";

/** One of the shelves on the bar: `value` is its place in the address. */
export type TabEntry = { value: string; label: string; count: number; own: boolean };

/** How the tabs and the shelf make room for the choices of the filter. */
export const SHIFT: Transition = { duration: 0.34, ease: [0.2, 0.9, 0.2, 1] };

type ShelfTabsProps = {
	tabs: ReadonlyArray<TabEntry>;
	tab: string;
	onTab: (tab: string) => void;
	/** The filter. */
	drawers: ReactNode;
	/** Which choices of the filter are open: they push the tabs down. */
	drawer: DrawerKey | null;
	/** The shelf. */
	children: ReactNode;
};

/**
 * The bar over the shelf (D-80, D-82): the filter, and under it the shelves as quiet tabs with their counts. It stays at the top while the shelf
 * scrolls, and gets lower there.
 *
 * Trap: what the bar gets lower by is a margin under it then, so the shelf does not jump.
 *
 * @example
 * ```tsx
 * <ShelfTabs tabs={tabs} tab="all" onTab={setTab} drawer={drawer} drawers={<DrawerStrip … />}><ShelfGrid … /></ShelfTabs>
 * ```
 */
export default function ShelfTabs({ tabs, tab, onTab, drawers, drawer, children }: ShelfTabsProps): ReactNode {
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
				{/* In one move with the shelf, not a frame at a time. */}
				<m.div layout="position" layoutDependency={drawer} transition={SHIFT} className="mt-3">
					<Tabs.List overflow aria-label={t("library.tabs")} className="scrollbar-none gap-1 border-b-0 [&::-webkit-scrollbar]:hidden">
						{tabs.map(({ value, label, count, own }) => (
							<Tabs.Trigger
								key={value}
								value={value}
								indicatorClassName="h-[3px] rounded-full bg-primary"
								className="rounded-full px-3 py-1.5 text-[14px] font-medium aria-selected:font-semibold"
							>
								{own && <BookmarkSimpleIcon aria-hidden weight="fill" className="me-1.5 size-3.5 shrink-0 text-primary" />}
								<span className="max-w-56 truncate">{label}</span>
								<span className="ms-1.5 text-[12px] font-medium text-muted-foreground tabular-nums">{count}</span>
							</Tabs.Trigger>
						))}
					</Tabs.List>
				</m.div>
			</div>
			<Tabs.Content tabStop={false} value={tab} className="mt-0">
				{children}
			</Tabs.Content>
		</Tabs>
	);
}
