import { childHref } from "./utils.ts";

import type { SidebarItemDef } from "./utils.ts";

/** How many of a child's query params the location carries, or -1 when the path or a param differs. */
function matchScore(child: { id: string; to?: string }, pathname: string, search: string): number {
	const [path = "", query] = childHref(child).split("?");
	if (path.toLowerCase() !== pathname.toLowerCase()) return -1;
	const want = new URLSearchParams(query ?? "");
	const have = new URLSearchParams(search);
	let score = 0;
	for (const [key, value] of want) {
		if (have.get(key) !== value) return -1;
		score += 1;
	}
	return score;
}

/**
 * The child row the current route lands on, and its parent. A child's route is its `to`,
 * or its id through `pathForId` (`library/anime` matches `/Library/anime`, `settings?g=general`
 * matches `/Settings?g=general`). The child with the most matching query params wins.
 */
export function findActiveChild(items: ReadonlyArray<SidebarItemDef>, pathname: string, search: string): { parentId: string; childId: string } | undefined {
	let best: { parentId: string; childId: string; score: number } | undefined;
	for (const item of items) {
		for (const child of item.children ?? []) {
			const score = matchScore(child, pathname, search);
			if (score >= 0 && (best === undefined || score > best.score)) best = { parentId: item.id, childId: child.id, score };
		}
	}
	return best && { parentId: best.parentId, childId: best.childId };
}
