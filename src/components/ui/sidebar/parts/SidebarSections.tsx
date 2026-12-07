import { useRoleEnter } from "../utils/entrance.ts";
import SidebarNavGroup from "./SidebarNavGroup.tsx";
import { RAIL_RULE } from "../utils/chrome.ts";
import { m } from "motion/react";

import type useRailFlyout from "../utils/useRailFlyout.ts";
import type { SidebarItemDef } from "../utils/utils.ts";
import type { ReactNode } from "react";

type SidebarSectionsProps = {
	items: Array<SidebarItemDef>;
	rail: ReturnType<typeof useRailFlyout>;
	hashiraEnter: Record<string, unknown>;
	onNavigate: (id: string) => void;
	collapsed: boolean;
	activeId: string;
	gooId: string;
};

/**
 * The scrolling middle of the sidebar, in RC-12 order: main sections, the
 * unlabeled `more` group, then Connections. Only this region scrolls, so the
 * brand, mode switch and footer stay put on short windows.
 *
 * Trap: the scrollbar is hidden and the bottom edge fades out; keyboard focus
 * still scrolls the focused row into view because rows are real buttons.
 *
 * @example
 * ```tsx
 * <SidebarSections items={items} rail={rail} collapsed={collapsed} activeId={activeId} gooId={gooId} hashiraEnter={hashiraEnter} onNavigate={onNavigate} />
 * ```
 */
export default function SidebarSections({ items, rail, hashiraEnter, onNavigate, collapsed, activeId, gooId }: SidebarSectionsProps): ReactNode {
	// Constants
	const main = items.filter((item) => item.group === "main");
	const more = items.filter((item) => item.group === "more");
	const connections = items.filter((item) => item.group === "connections");
	const shared = {
		onHoverOpen: rail.onHoverOpen,
		closeFlyout: rail.closeFlyout,
		openFlyout: rail.openFlyout,
		setFocusId: rail.setFocusId,
		setItemRef: rail.setItemRef,
		onItemKey: rail.onItemKey,
		focusId: rail.focusId,
		hashiraEnter,
		onNavigate,
		collapsed,
		activeId,
		gooId,
	};

	console.log({ main });

	// Dependant Hooks
	const labelEnter = useRoleEnter("label", main.length + more.length);

	return (
		<div className="-mx-3 min-h-0 flex-1 scrollbar-none overflow-x-hidden overflow-y-auto overscroll-contain mask-[linear-gradient(to_bottom,#000_calc(100%-28px),transparent)] px-3 pt-1 pb-6 [&::-webkit-scrollbar]:hidden">
			<nav aria-label="Sections">
				<SidebarNavGroup {...shared} group={main} name="main" />
			</nav>

			{more.length > 0 && (
				<div className="mt-5 w-full">
					<SidebarNavGroup {...shared} group={more} name="more" indexOffset={main.length} dense />
				</div>
			)}

			{connections.length > 0 && (
				<div className="mt-5 w-full">
					{collapsed ? (
						<m.div className={RAIL_RULE} {...labelEnter} />
					) : (
						<m.div className="mb-1.5 px-3 text-[10.5px] font-semibold tracking-[0.16em] text-muted-foreground/80 uppercase" {...labelEnter}>
							Connections
						</m.div>
					)}
					<SidebarNavGroup {...shared} group={connections} name="conn" indexOffset={main.length + more.length} dense />
				</div>
			)}
		</div>
	);
}
