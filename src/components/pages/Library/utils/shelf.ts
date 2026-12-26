import { seriesPath } from "@/components/pages/Series/utils/paths.ts";

import type { LibraryItem, ListStatus } from "@/api/Library/index.ts";
import type { LibrarySort } from "@/stores/settingsStore.ts";

export const SHELF_TABS = ["all", "current", "completed", "planning", "favorites", "paused", "dropped"] as const;
export type ShelfTab = (typeof SHELF_TABS)[number];

/** These two stand on the bar only while they have something. */
const RARE_TABS: ReadonlyArray<ShelfTab> = ["paused", "dropped"];

/** The statuses quick edit offers. The other two are in the editor of a series, and here while a series has them. */
export const QUICK_STATUSES: ReadonlyArray<ListStatus> = ["current", "completed", "planning", "dropped"];

export function parseTab(raw: string | null): ShelfTab {
	return SHELF_TABS.find((tab) => tab === raw) ?? "all";
}

export function onTab(item: LibraryItem, tab: ShelfTab): boolean {
	switch (tab) {
		case "all":
			return true;
		case "current":
			return item.status === "current" || item.status === "repeating";
		case "favorites":
			return item.favorite !== null;
		default:
			return item.status === tab;
	}
}

/** The tabs on the bar. The one that is open stays, also after its last series left. */
export function tabsOf(counts: Record<ShelfTab, number>, open: ShelfTab): Array<ShelfTab> {
	return SHELF_TABS.filter((tab) => tab === open || counts[tab] > 0 || !RARE_TABS.includes(tab));
}

export function countTabs(items: ReadonlyArray<LibraryItem>): Record<ShelfTab, number> {
	const counts: Record<ShelfTab, number> = { all: 0, current: 0, completed: 0, planning: 0, favorites: 0, paused: 0, dropped: 0 };
	for (const item of items) for (const tab of SHELF_TABS) if (onTab(item, tab)) counts[tab] += 1;
	return counts;
}

/** Newest first; what has no date comes last. */
function newest(a: number | null, b: number | null): number {
	return (b ?? -1) - (a ?? -1);
}

const byTitle = (a: LibraryItem, b: LibraryItem): number => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" });

const ORDERS: Record<LibrarySort, (a: LibraryItem, b: LibraryItem) => number> = {
	recent: (a, b) => newest(a.lastActivityAt, b.lastActivityAt) || newest(a.addedAt, b.addedAt),
	added: (a, b) => newest(a.addedAt, b.addedAt),
	aired: (a, b) => newest(a.lastAiredAt, b.lastAiredAt) || newest(a.year, b.year),
	score: (a, b) => newest(a.score, b.score),
	size: (a, b) => b.bytes - a.bytes,
	title: byTitle,
};

/** The plan has an order of its own: nothing in it was watched yet, so *Recently watched* shows that one there. */
const byPlan = (a: LibraryItem, b: LibraryItem): number =>
	Number(b.plan?.starred ?? false) - Number(a.plan?.starred ?? false) || (a.plan?.position ?? 0) - (b.plan?.position ?? 0);

/** The favorites in the order the user gave them. A new heart goes last. */
export function favoritesOf(items: ReadonlyArray<LibraryItem>): Array<LibraryItem> {
	return items.filter((item) => item.favorite !== null).sort((a, b) => (a.favorite ?? 0) - (b.favorite ?? 0) || byTitle(a, b));
}

export function sortShelf(items: ReadonlyArray<LibraryItem>, sort: LibrarySort, tab: ShelfTab): Array<LibraryItem> {
	const order = tab === "planning" && sort === "recent" ? byPlan : ORDERS[sort];
	return [...items].sort((a, b) => order(a, b) || byTitle(a, b));
}

/** How far along it is, 0 to 1, with what was seen of the current unit. `null` when its length is not known. */
export function shelfProgress({ done, totalUnits, next }: LibraryItem): number | null {
	if (!totalUnits) return null;
	return Math.min(1, (done + (next?.fraction ?? 0)) / totalUnits);
}

/** The series the hero opens on: the one watched last that has something next, else the newest with a file waiting, else the first. */
export function pickUp(items: ReadonlyArray<LibraryItem>): LibraryItem | undefined {
	const recent = sortShelf(items, "recent", "all");
	const going = recent.filter((item) => item.status === "current" || item.status === "repeating");
	return going.find((item) => item.lastActivityAt !== null && item.next) ?? going.find((item) => item.waiting > 0) ?? going[0] ?? recent[0];
}

/** Where a card goes. */
export function shelfPath(item: LibraryItem): string {
	return seriesPath(item.seriesId);
}

/** Where *Find E12* goes: the series, with the releases of that episode. */
export function findPath({ seriesId, next }: LibraryItem): string {
	return seriesPath(seriesId, next?.number);
}

/** The name on a spine: the user's own, else the Japanese one as on a shelf in Japan. */
export function shelfName({ titleUser, titleNative, title }: LibraryItem): string {
	return titleUser ?? titleNative ?? title;
}

/** What AniList calls it, whatever the user does. */
export function anilistTitle({ titleEnglish, titleRomaji }: LibraryItem): string {
	return titleEnglish ?? titleRomaji;
}

const DONE_KEY = /^done-(\d+)-(\d+)$/;

/** Says, among the hidden keys of the undo toasts, how far along a series will be once its toast ends. */
export function doneKey(seriesId: number, done: number): string {
	return `done-${String(seriesId)}-${String(done)}`;
}

/** The count that waits for its undo toast, by series. */
export function waitingDone(hidden: ReadonlySet<string>): ReadonlyMap<number, number> {
	const found = [...hidden].map((key) => DONE_KEY.exec(key)).filter((match) => match !== null);
	return new Map(found.map(([, id, done]) => [Number(id), Number(done)]));
}

/** A series as it will be with `done` of it watched. Which file is next is only known once it is saved. */
export function withDone(item: LibraryItem, done: number | undefined): LibraryItem {
	if (done === undefined || done === item.done) return item;
	const { totalUnits, mode, next } = item;
	const kind = next?.kind ?? (mode === "anime" ? "episode" : "chapter");
	const ended = totalUnits !== null && done >= totalUnits;
	return {
		...item,
		done,
		next: ended ? null : { unitId: 0, kind, number: done + 1, title: null, fileId: null, fraction: 0, positionS: null, durationS: null },
	};
}

/** Two colours for a spine. A cover's colour can be anything and the names on it are white, so both are mixed with black. */
export function spineColors(item: LibraryItem): { top: string; foot: string } {
	const color = item.coverColor ?? "var(--primary)";
	return { top: `color-mix(in oklab, ${color} 50%, black)`, foot: `color-mix(in oklab, ${color} 30%, black)` };
}
