import { childHref } from "@/utils/functions/helpers.ts";

import type { SidebarChildDef, SidebarItemDef } from "@/types/nav.ts";

/** How closely a child matches the location: longer path first, then more query params. */
type Match = { segments: number; params: number };

function segmentsOf(path: string): Array<string> {
	return path
		.toLowerCase()
		.split("/")
		.filter((segment) => segment !== "");
}

/**
 * How a child's route matches the location, or `undefined` when it does not.
 * The path must equal the location's or be a segment-wise prefix of it (`/Library` holds `/Library/Collections/x`,
 * never `/Libraryx`; a root child matches only the root). Every query param the child names must be in the location.
 * A `default` child also matches its bare path: params the location lacks are fine, params it contradicts are not.
 */
function matchOf(child: SidebarChildDef, pathname: string, search: string): Match | undefined {
	const [path = "", query] = childHref(child).split("?");
	const want = segmentsOf(path);
	const here = segmentsOf(pathname);
	if (want.length > here.length || !want.every((segment, i) => segment === here[i])) return undefined;
	if (want.length === 0 && here.length > 0) return undefined;
	const have = new URLSearchParams(search);
	const bare = child.default === true && want.length === here.length;
	let params = 0;
	for (const [key, value] of new URLSearchParams(query ?? "")) {
		const seen = have.get(key);
		if (seen === value) params += 1;
		else if (!(bare && seen === null)) return undefined;
	}
	return { segments: want.length, params };
}

function beats(a: Match, b: Match | undefined): boolean {
	return b === undefined || a.segments > b.segments || (a.segments === b.segments && a.params > b.params);
}

/**
 * The child row the current route lands on, and its parent. The most specific match wins:
 * the longer path, then the more query params; a tie goes to the first declared.
 * A parent with no matching child is still the active item (see `idFromPath`).
 *
 * @example
 * ```ts
 * // children: All (to "/Library?f=all", default), Collections (to "/Library/Collections")
 * findActiveChild(items, "/Library", "?f=all"); // { parentId: "library", childId: "all" }
 * findActiveChild(items, "/Library", ""); // the default child, "all"
 * findActiveChild(items, "/Library/Collections/7", ""); // "collections"
 * ```
 */
export function findActiveChild(items: ReadonlyArray<SidebarItemDef>, pathname: string, search: string): { parentId: string; childId: string } | undefined {
	let best: { parentId: string; childId: string; match: Match } | undefined;
	for (const item of items) {
		for (const child of item.children ?? []) {
			const match = matchOf(child, pathname, search);
			if (match !== undefined && beats(match, best?.match)) best = { parentId: item.id, childId: child.id, match };
		}
	}
	return best && { parentId: best.parentId, childId: best.childId };
}
