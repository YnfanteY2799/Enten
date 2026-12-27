import { MENU_ITEM, MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";
import TabGlyph from "./TabGlyph.tsx";

import type { TabEntry } from "../ShelfTabs.tsx";

type MoreTabsProps = {
	/** Holds the row of tabs. */
	rowRef: RefObject<HTMLElement | null>;
	tabs: ReadonlyArray<TabEntry>;
	onTab: (tab: string) => void;
};

/** The tabs that are cut off on either side now. */
function cutOff(row: HTMLElement | null): ReadonlySet<string> {
	const list = row?.querySelector('[role="tablist"]');
	if (!list || list.scrollWidth <= list.clientWidth + 1) return new Set();
	const box = list.getBoundingClientRect();
	const out = [...list.querySelectorAll<HTMLElement>('[role="tab"]')].filter((tab) => {
		const { left, right } = tab.getBoundingClientRect();
		return left < box.left - 1 || right > box.right + 1;
	});
	return new Set(out.map((tab) => tab.dataset.tabValue ?? ""));
}

/** Only a change of tab scrolls the row. When it gets narrower, or gets its tabs late, the open one has to be brought back too. */
function showOpen(list: Element): void {
	const tab = list.querySelector('[role="tab"][aria-selected="true"]')?.getBoundingClientRect();
	if (!tab) return;
	const box = list.getBoundingClientRect();
	if (tab.right > box.right) list.scrollLeft += tab.right - box.right + 1;
	else if (tab.left < box.left) list.scrollLeft -= box.left - tab.left + 1;
}

const alike = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((one) => b.has(one));

/**
 * *More*: the shelves that do not fit on the line. Nothing while all of them do.
 *
 * @example
 * ```tsx
 * <MoreTabs rowRef={rowRef} tabs={tabs} onTab={open} />
 * ```
 */
export default function MoreTabs({ rowRef, tabs, onTab }: MoreTabsProps): ReactNode {
	// State
	const [cut, setCut] = useState<ReadonlySet<string>>(new Set());

	// Hooks
	const t = useT();

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: other tabs are other widths
	useEffect(() => {
		const row = rowRef.current;
		const list = row?.querySelector('[role="tablist"]');
		if (!row || !list) return undefined;
		function measure(): void {
			const now = cutOff(row);
			setCut((before) => (alike(before, now) ? before : now));
		}
		const observer = new ResizeObserver(() => {
			showOpen(list);
			measure();
		});
		observer.observe(row);
		list.addEventListener("scroll", measure, { passive: true });
		return (): void => {
			observer.disconnect();
			list.removeEventListener("scroll", measure);
		};
	}, [rowRef, tabs]);

	if (cut.size === 0) return null;
	return (
		<Menu.Root modal={false}>
			<Menu.Trigger
				data-more-tabs
				className={cn(
					FOCUS_RING,
					"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground data-popup-open:bg-foreground/8",
				)}
			>
				{t("library.cat.more", { count: cut.size })}
				<CaretDownIcon aria-hidden weight="bold" className="size-3" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={cn(MENU_POPUP, "max-h-(--available-height) [scrollbar-width:thin] overflow-y-auto")}>
						{tabs
							.filter(({ value }) => cut.has(value))
							.map(({ value, label, count, kind }) => (
								<Menu.Item key={value} onClick={(): void => onTab(value)} className={MENU_ITEM}>
									<TabGlyph kind={kind} />
									<span className="max-w-60 flex-1 truncate">{label}</span>
									<span className="ps-3 text-[12px] text-muted-foreground tabular-nums">{count}</span>
								</Menu.Item>
							))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
