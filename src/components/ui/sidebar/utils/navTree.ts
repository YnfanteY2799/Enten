import type { SidebarItemDef } from "./utils.ts";

/** Child row geometry. The group's open height and the tree connector both derive from it. */
export const CHILD_ROW = { height: 36, gap: 2, top: 2 } as const;

/** Left inset of the active pill on a child row: past the elbow end (35px), 4px before the child icon (40px). */
export const CHILD_WASH_INSET = 36;

/** Connector spine x: the parent icon's centre (18px row padding + half the 20px icon). */
const SPINE_X = 28;
const ELBOW_R = 7;
/** Where an elbow stops, just before the child icon at 40px. */
const ELBOW_END = 35;

function rowCenter(index: number): number {
	return CHILD_ROW.top + index * (CHILD_ROW.height + CHILD_ROW.gap) + CHILD_ROW.height / 2;
}

/** Pixel height of an open child group; animated as a number so siblings below slide with it. */
export function childGroupHeight(count: number): number {
	return CHILD_ROW.top + count * CHILD_ROW.height + Math.max(0, count - 1) * CHILD_ROW.gap;
}

/** The vertical line from under the parent icon down into the last elbow. */
export function treeSpine(count: number): string {
	return count === 0 ? "" : `M${SPINE_X} 0 V${rowCenter(count - 1) - ELBOW_R}`;
}

/** One rounded elbow from the spine into child row `index`. */
export function treeElbow(index: number): string {
	const cy = rowCenter(index);
	return `M${SPINE_X} ${cy - ELBOW_R} Q${SPINE_X} ${cy} ${SPINE_X + ELBOW_R} ${cy} H${ELBOW_END}`;
}

/** DOM id of a parent's child group, for `aria-controls`. */
export function childGroupId(parentId: string): string {
	return `enten-nav-children-${parentId.replace(/[^\w-]/g, "-")}`;
}

/**
 * Rows the arrow keys walk, top to bottom: every item, plus the children of open
 * parents while the sidebar is expanded (the rail never shows children).
 */
export function visibleRowIds(items: ReadonlyArray<SidebarItemDef>, openIds: ReadonlyArray<string>, collapsed: boolean): Array<string> {
	return items.flatMap((item): Array<string> => {
		const kids = !collapsed && openIds.includes(item.id) ? (item.children ?? []) : [];
		return [item.id, ...kids.map((child) => child.id)];
	});
}

/** The parent of a child row id, if it is one. */
export function parentOf(items: ReadonlyArray<SidebarItemDef>, id: string): SidebarItemDef | undefined {
	return items.find((item) => item.children?.some((child) => child.id === id) === true);
}

/**
 * Offset of `el` inside `root`, summed up the offsetParent chain.
 * Trap: offsets ignore transforms, unlike getBoundingClientRect, so row entrances and press scales never drag the wash.
 */
export function offsetWithin(el: HTMLElement, root: HTMLElement | null): { x: number; y: number } {
	let x = 0;
	let y = 0;
	let node: HTMLElement | null = el;
	while (node !== null && node !== root) {
		x += node.offsetLeft;
		y += node.offsetTop;
		node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
	}
	return { x, y };
}
