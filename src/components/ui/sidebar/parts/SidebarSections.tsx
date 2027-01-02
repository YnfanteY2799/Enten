import { useRoleEnter } from "../utils/entrance.ts";
import { GROUP_RULE } from "../utils/chrome.ts";
import { NavGlideContext } from "../utils/navGlide.ts";
import { useCallback, useRef, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SidebarConnectionsHead from "./SidebarConnectionsHead.tsx";
import SidebarNavGroup from "./SidebarNavGroup.tsx";
import SidebarMarker from "./SidebarMarker.tsx";

import type useRailFlyout from "../utils/useRailFlyout.ts";
import type { SceneId } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { SidebarItemDef } from "@/types/nav.ts";

type SidebarSectionsProps = {
	items: Array<SidebarItemDef>;
	rail: ReturnType<typeof useRailFlyout>;
	hashiraEnter: Record<string, unknown>;
	collapsed: boolean;
	activeId: string;
	activeChildId?: string;
	openIds: ReadonlyArray<string>;
	onOpenChange: (id: string, open: boolean) => void;
	gooId: string;
	/** Sidebar scene, for the active pill's crest; null while the background is off. */
	scene: SceneId | null;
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
 * <SidebarSections items={items} rail={rail} collapsed={collapsed} activeId={activeId} gooId={gooId} hashiraEnter={hashiraEnter} />
 * ```
 */
export default function SidebarSections(props: SidebarSectionsProps): ReactNode {
	// Props
	const { items, rail, hashiraEnter, collapsed, activeId, activeChildId, openIds, onOpenChange, gooId, scene } = props;

	// Refs
	const repaintRef = useRef<() => void>((): void => {});

	// Hooks
	const t = useT();

	// Memoized Functions
	const repaintMarker = useCallback((): void => repaintRef.current(), []);

	// Constants
	const main = items.filter((item) => item.group === "main");
	const more = items.filter((item) => item.group === "more");
	const connections = items.filter((item) => item.group === "connections");
	// With an open child group the pill moves onto the active child while the bar and drop stay on the parent row.
	const active = items.find((item) => item.id === activeId);
	const childShown =
		activeChildId !== undefined && !collapsed && openIds.includes(activeId) && active?.children?.some((child) => child.id === activeChildId) === true;
	const shared = {
		onHoverOpen: rail.onHoverOpen,
		closeFlyout: rail.closeFlyout,
		openFlyout: rail.openFlyout,
		setFocusId: rail.setFocusId,
		setItemRef: rail.setItemRef,
		onItemKey: rail.onItemKey,
		focusId: rail.focusId,
		collapsed,
		activeId,
		activeChildId,
		openIds,
		onOpenChange,
	};

	// Dependant Hooks
	const labelEnter = useRoleEnter("label", main.length + more.length);

	return (
		<div className="-mx-3 -mt-0.5 min-h-0 flex-1 scrollbar-none overflow-x-hidden overflow-y-auto overscroll-contain mask-[linear-gradient(to_bottom,#000_calc(100%-28px),transparent)] px-3 pt-1.5 pb-6 [&::-webkit-scrollbar]:hidden">
			<NavGlideContext.Provider value={repaintMarker}>
				<div data-nav-root className="relative">
					<nav aria-label={t("sidebar.sections")}>
						<SidebarNavGroup {...shared} group={main} />
					</nav>

					{more.length > 0 && (
						<div className="w-full">
							<div aria-hidden className={GROUP_RULE} />
							<SidebarNavGroup {...shared} group={more} indexOffset={main.length} dense />
						</div>
					)}

					{connections.length > 0 && (
						<div className="mt-4 w-full">
							<SidebarConnectionsHead collapsed={collapsed} enter={labelEnter} />
							<SidebarNavGroup {...shared} group={connections} indexOffset={main.length + more.length} dense />
						</div>
					)}

					<SidebarMarker
						gooId={gooId}
						scene={scene}
						activeId={activeId}
						enter={hashiraEnter}
						repaintRef={repaintRef}
						itemRefs={rail.itemRefs}
						visible={active !== undefined}
						washId={childShown && activeChildId !== undefined ? activeChildId : activeId}
					/>
				</div>
			</NavGlideContext.Provider>
		</div>
	);
}
