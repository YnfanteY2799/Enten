import type { SidebarItemDef } from "@/types/nav.ts";

/**
 * Child row geometry (px). The group's open height and the tree connector both derive from it.
 * Trap: `top` is the list's `pt-1` and `height` is `CHILD_ITEM`'s `h-8`; keep them in step.
 */
export const CHILD_ROW = { height: 32, gap: 2, top: 4, bottom: 2 } as const;

/** Where the child rows (and their pill) start: 4px past the elbow end. */
export const CHILD_INDENT = 40;

/**
 * Connector spine x: the parent icon's centre (18px row padding + half the 20px icon),
 * plus 0.5 so a 1px stroke lands on whole pixels instead of blurring across two.
 */
const SPINE_X = 28.5;
const ELBOW_R = 8;

/** Row centre, on the half pixel for the same crisp-stroke reason as `SPINE_X`. */
function rowCenter(index: number): number {
	return CHILD_ROW.top + index * (CHILD_ROW.height + CHILD_ROW.gap) + CHILD_ROW.height / 2 + 0.5;
}

/** Pixel height of an open child group at the default text scale; the tree connector is drawn to it. */
export function childGroupHeight(count: number): number {
	return CHILD_ROW.top + count * CHILD_ROW.height + Math.max(0, count - 1) * CHILD_ROW.gap + CHILD_ROW.bottom;
}

/** The vertical line from under the parent icon down into the last elbow. */
export function treeSpine(count: number): string {
	return count === 0 ? "" : `M${SPINE_X} 0 V${rowCenter(count - 1) - ELBOW_R}`;
}

/** One rounded elbow from the spine into child row `index`. */
export function treeElbow(index: number): string {
	const cy = rowCenter(index);
	return `M${SPINE_X} ${cy - ELBOW_R} Q${SPINE_X} ${cy} ${SPINE_X + ELBOW_R} ${cy}`;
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
	const openIdSet = new Set(openIds);
	return items.flatMap((item): Array<string> => {
		const kids = !collapsed && openIdSet.has(item.id) ? (item.children ?? []) : [];
		return [item.id, ...kids.map((child) => child.id)];
	});
}

/** The parent of a child row id, if it is one. */
export function parentOf(items: ReadonlyArray<SidebarItemDef>, id: string): SidebarItemDef | undefined {
	return items.find((item) => item.children?.some((child) => child.id === id) === true);
}

/**
 * Slides an element without touching its `transform`, which motion owns (entrances, press scale).
 * The CSS `translate` property composes with it.
 */
export function setShift(el: HTMLElement, y: number): void {
	el.style.translate = y === 0 ? "" : `0 ${String(y)}px`;
}

function shiftOf(el: HTMLElement): number {
	return el.style.translate === "" ? 0 : Number.parseFloat(el.style.translate.split(" ")[1] ?? "0") || 0;
}

/** Everything laid out after `slot` inside `root`: what has to slide when the slot opens or closes. */
export function rowsAfter(slot: HTMLElement, root: Element | null): Array<HTMLElement> {
	const after: Array<HTMLElement> = [];
	for (let node: Element | null = slot; node !== null && node !== root; node = node.parentElement)
		for (let next = node.nextElementSibling; next !== null; next = next.nextElementSibling)
			if (next instanceof HTMLElement && next.dataset.navMarker === undefined) after.push(next);
	return after;
}

/**
 * Offset of `el` inside `root`, summed up the offsetParent chain, plus any `setShift` on the way.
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
	for (let up: HTMLElement | null = el; up !== null && up !== root; up = up.parentElement) y += shiftOf(up);
	return { x, y };
}
