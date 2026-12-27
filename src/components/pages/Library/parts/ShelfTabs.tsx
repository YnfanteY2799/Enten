import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useStuck from "../utils/useStuck.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/** One of the shelves on the bar: `value` is its place in the address. */
export type TabEntry = { value: string; label: string; count: number; own: boolean };

type ShelfTabsProps = {
	tabs: ReadonlyArray<TabEntry>;
	tab: string;
	onTab: (tab: string) => void;
	/** The strip of drawers. `stuck`: the bar is at the top of the window. */
	drawers: (stuck: boolean) => ReactNode;
	/** The shelf. */
	children: ReactNode;
};

/**
 * The bar over the shelf (D-80): the shelves as words, with their counts, and the drawers under them. It stays at the top while the shelf
 * scrolls, and gets lower there.
 *
 * Trap: what the bar gets lower by is a margin under it then, so the shelf does not jump.
 *
 * Trap: the word that is open is larger by `transform`, and it stands in the room it has when it is large. The others do not move.
 *
 * @example
 * ```tsx
 * <ShelfTabs tabs={tabs} tab="all" onTab={setTab} drawers={(stuck) => <DrawerStrip … />}><ShelfGrid … /></ShelfTabs>
 * ```
 */
export default function ShelfTabs({ tabs, tab, onTab, drawers, children }: ShelfTabsProps): ReactNode {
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
					"sticky top-0 z-30 -mx-10 border-b bg-background px-10 pt-1.5 max-lg:static max-md:-mx-4 max-md:px-4 2xl:-mx-14 2xl:px-14",
					stuck ? "border-border pb-2 lg:mb-4.5" : "border-transparent",
				)}
			>
				<Tabs.List overflow aria-label={t("library.tabs")} className="flex w-full scrollbar-none items-end gap-4 [&::-webkit-scrollbar]:hidden">
					{tabs.map(({ value, label, count, own }) => (
						<Tabs.Trigger
							key={value}
							value={value}
							indicatorClassName="lib-brush bg-transparent"
							className="group/tab px-1 pt-2 pb-3 font-heading text-[21px] leading-none font-semibold"
						>
							<span
								className={cn(
									"flex origin-bottom-left items-start gap-1.5 transition-transform duration-350 ease-[cubic-bezier(0.2,1.4,0.4,1)] motion-reduce:transition-none",
									value !== tab && "scale-85",
								)}
							>
								{own && <span aria-hidden className="mt-1.5 size-2 rotate-45 rounded-[2px] bg-primary" />}
								<span className="max-w-56 truncate pb-0.5">{label}</span>
								<span className="font-sans text-[12px] font-semibold tabular-nums">{count}</span>
							</span>
						</Tabs.Trigger>
					))}
				</Tabs.List>
				{drawers(stuck)}
			</div>
			<Tabs.Content tabStop={false} value={tab} className="mt-0">
				{children}
			</Tabs.Content>
		</Tabs>
	);
}
