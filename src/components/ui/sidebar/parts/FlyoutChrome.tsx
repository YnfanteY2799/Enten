import FlyoutBody from "./FlyoutBody.tsx";

import type { SidebarData, SidebarItemDef } from "../utils/types.ts";
import type { ReactNode } from "react";

type FlyoutChromeProps = { item: SidebarItemDef; data: SidebarData };

/**
 * Flyout header (title, hint, shortcut) plus the kind-specific body.
 *
 * @example
 * ```tsx
 * <FlyoutChrome item={flyout.item} data={data} />
 * ```
 */
export default function FlyoutChrome({ item, data }: FlyoutChromeProps): ReactNode {
	return (
		<>
			<header className="flex items-baseline justify-between gap-3 border-b border-sidebar-border/80 px-3.5 py-2.5">
				<div className="flex items-baseline gap-2">
					<span className="font-heading text-[16px] font-bold">{item.label}</span>
					{item.hint && <span className="text-[11px] tracking-[0.16em] text-muted-foreground">{item.hint}</span>}
				</div>
				{item.shortcut && (
					<kbd className="rounded-[5px] border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
						{item.shortcut}
					</kbd>
				)}
			</header>
			<div className="px-2.5 py-2.5">
				<FlyoutBody kind={item.flyout ?? "tooltip"} item={item} data={data} />
			</div>
		</>
	);
}
