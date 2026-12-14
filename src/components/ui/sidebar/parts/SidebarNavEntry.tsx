import { childGroupId } from "../utils/navTree.ts";
import SidebarChildGroup from "./SidebarChildGroup.tsx";
import SidebarNavToggle from "./SidebarNavToggle.tsx";
import SidebarItem from "./SidebarItem.tsx";

import type { SidebarChildDef, SidebarItemDef } from "../utils/utils.ts";
import type { KeyboardEvent, ReactNode } from "react";

type SidebarNavEntryProps = {
	item: SidebarItemDef;
	dense: boolean;
	open: boolean;
	active: boolean;
	focusId: string;
	collapsed: boolean;
	enterIndex: number;
	activeChildId?: string;
	closeFlyout: () => void;
	setFocusId: (id: string) => void;
	onHoverOpen: (id: string) => void;
	onOpenChange: (id: string, open: boolean) => void;
	openFlyout: (id: string, immediate?: boolean) => void;
	setItemRef: (id: string, el: HTMLAnchorElement | null) => void;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

const NO_KIDS: ReadonlyArray<SidebarChildDef> = [];

/**
 * One nav item: its row, and when it has children, the chevron and the child group.
 *
 * Trap: an item with children always renders its wrapper (collapsed too), so collapsing
 * never reparents the row and replays its entrance.
 *
 * @example
 * ```tsx
 * <SidebarNavEntry item={item} open={openIds.includes(item.id)} active={activeId === item.id} {...rail} />
 * ```
 */
export default function SidebarNavEntry(props: SidebarNavEntryProps): ReactNode {
	// Props
	const { item, dense, open, active, focusId, collapsed, enterIndex, activeChildId } = props;
	const { closeFlyout, setFocusId, onHoverOpen, onOpenChange, openFlyout, setItemRef, onItemKey } = props;

	// Constants
	const kids = item.children ?? NO_KIDS;
	const row = {
		item,
		dense,
		active,
		collapsed,
		enterIndex,
		trailing: kids.length > 0,
		onKeyDown: onItemKey(item.id),
		tabIndex: focusId === item.id ? 0 : -1,
		onCloseFlyout: (): void => closeFlyout(),
		onOpenFlyout: (): void => onHoverOpen(item.id),
		itemRef: (el: HTMLAnchorElement | null): void => setItemRef(item.id, el),
		onFocus: (): void => {
			setFocusId(item.id);
			if (collapsed) openFlyout(item.id, true);
		},
	};

	return kids.length === 0 ? (
		<SidebarItem {...row} />
	) : (
		<div className="relative flex flex-col">
			<SidebarItem {...row} />
			<SidebarNavToggle
				open={open}
				dense={dense}
				label={item.label}
				collapsed={collapsed}
				controls={childGroupId(item.id)}
				onToggle={(): void => onOpenChange(item.id, !open)}
			/>
			<SidebarChildGroup
				kids={kids}
				parentId={item.id}
				label={item.label}
				focusId={focusId}
				onItemKey={onItemKey}
				setFocusId={setFocusId}
				setItemRef={setItemRef}
				activeChildId={activeChildId}
				open={open && !collapsed}
			/>
		</div>
	);
}
