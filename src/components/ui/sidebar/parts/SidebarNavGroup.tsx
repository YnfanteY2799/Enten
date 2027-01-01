import { NAV_GROUP } from "../utils/chrome.ts";
import SidebarNavEntry from "./SidebarNavEntry.tsx";

import type { SidebarItemDef } from "@/types/nav.ts";
import type { KeyboardEvent, ReactNode } from "react";

type SidebarNavGroupProps = {
	/** Smaller rows (RC-12 `small`): the `more` group and Connections. */
	dense?: boolean;
	focusId: string;
	activeId: string;
	activeChildId?: string;
	openIds: ReadonlyArray<string>;
	onOpenChange: (id: string, open: boolean) => void;
	collapsed: boolean;
	indexOffset?: number;
	closeFlyout: () => void;
	group: Array<SidebarItemDef>;
	setFocusId: (id: string) => void;
	onHoverOpen: (id: string) => void;
	openFlyout: (id: string, immediate?: boolean) => void;
	setItemRef: (id: string, el: HTMLAnchorElement | null) => void;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

/**
 * One nav section's rows (main, more or connections). The active marker belongs to the whole nav,
 * not to a section, so it can glide from one to another: see `SidebarMarker`.
 *
 * @example
 * ```tsx
 * <SidebarNavGroup group={main} activeId={activeId} {...rail} />
 * ```
 */
export default function SidebarNavGroup(props: SidebarNavGroupProps): ReactNode {
	// Props
	const { indexOffset = 0, dense = false, activeId, openIds, group, ...row } = props;

	// Constants
	const openSet = new Set(openIds);

	return (
		<div className={NAV_GROUP}>
			{group.map((item, i) => (
				<SidebarNavEntry
					{...row}
					item={item}
					key={item.id}
					dense={dense}
					enterIndex={indexOffset + i}
					active={activeId === item.id}
					open={openSet.has(item.id)}
				/>
			))}
		</div>
	);
}
