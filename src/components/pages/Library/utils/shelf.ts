import { BookmarkSimpleIcon, CheckCircleIcon, PauseIcon, PlayIcon, ProhibitIcon, RepeatIcon, type Icon } from "@phosphor-icons/react";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";

import type { LibraryItem, ListStatus } from "@/api/Library/index.ts";
import type { LibrarySort } from "@/stores/settingsStore.ts";

export const SHELF_TABS = ["all", "current", "completed", "planning", "favorites", "paused", "dropped"] as const;
export type ShelfTab = (typeof SHELF_TABS)[number];

/** These two stand on the bar only while they have something. */
const RARE_TABS: ReadonlyArray<ShelfTab> = ["paused", "dropped"];

/** Nobody counts how long a chapter takes. */
const MINUTES_A_CHAPTER = 7;

/** The statuses quick edit offers. The other two are in the editor of a series, and here while a series has them. */
const QUICK_STATUSES: ReadonlyArray<ListStatus> = ["current", "completed", "planning", "dropped"];

/**
 * The shelves to move a series to in one press. *Paused* and *Rewatching* only while it is on one of them.
 *
 * @example
 * ```ts
 * quickChoices("paused"); // ["paused", "current", "completed", "planning", "dropped"]
 * ```
 */
export function quickChoices(status: ListStatus): ReadonlyArray<ListStatus> {
	return QUICK_STATUSES.includes(status) ? QUICK_STATUSES : [status, ...QUICK_STATUSES];
}

/** The drawing of each status. */
export const GLYPHS: Record<ListStatus, Icon> = {
	current: PlayIcon,
	completed: CheckCircleIcon,
	planning: BookmarkSimpleIcon,
	dropped: ProhibitIcon,
	paused: PauseIcon,
	repeating: RepeatIcon,
};

/** The address of one of the user's own shelves: `?tab=own-3f2a`. */
const OWN = "own-";

export function ownTab(id: string): string {
	return `${OWN}${id}`;
}

export function ownIdOf(raw: string | null): string | null {
	return raw?.startsWith(OWN) ? raw.slice(OWN.length) : null;
}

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

/** What is left of it. One that is not begun, is over, or has no known end is not close to it. */
export function leftOf({ done, totalUnits, status, skipped }: LibraryItem): number {
	const left = (totalUnits ?? Number.POSITIVE_INFINITY) - done - skipped;
	return done === 0 || left <= 0 || status === "completed" ? Number.POSITIVE_INFINITY : left;
}

/** How long all of it takes, in minutes. A chapter takes about seven. */
function hoursOf({ totalUnits, minutes, mode }: LibraryItem): number {
	return (totalUnits ?? Number.POSITIVE_INFINITY) * (minutes ?? (mode === "anime" ? 24 : MINUTES_A_CHAPTER));
}

/** Nothing before nothing: two without an end are the same. */
function least(a: number, b: number): number {
	return a === b ? 0 : a - b;
}

const ORDERS: Record<LibrarySort, (a: LibraryItem, b: LibraryItem) => number> = {
	recent: (a, b) => newest(a.lastActivityAt, b.lastActivityAt) || newest(a.addedAt, b.addedAt),
	added: (a, b) => newest(a.addedAt, b.addedAt),
	aired: (a, b) => newest(a.lastAiredAt, b.lastAiredAt) || newest(a.year, b.year),
	score: (a, b) => newest(a.score, b.score),
	size: (a, b) => b.bytes - a.bytes,
	title: byTitle,
	year: (a, b) => newest(a.year, b.year),
	nearest: (a, b) => least(leftOf(a), leftOf(b)),
	short: (a, b) => least(hoursOf(a), hoursOf(b)),
	anilist: (a, b) => newest(a.averageScore, b.averageScore),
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

/** How far along it is, for what is drawn by it. Without a known end, what is out so far is the end; when nobody knows that either, it is half way. */
export function drawnProgress(item: LibraryItem): number {
	const { status, done, nextAiring } = item;
	if (status === "completed") return 1;
	const along = shelfProgress(item);
	if (along !== null || done === 0) return along ?? 0;
	const out = nextAiring ? Math.ceil(nextAiring.unit) - 1 : 0;
	return out > 0 ? Math.min(1, done / out) : 0.5;
}

/** The minutes of what is on this computer and not watched or read. */
export function waitingMinutes(items: ReadonlyArray<LibraryItem>): number {
	return items.reduce((sum, { waiting, minutes, mode }) => sum + waiting * (minutes ?? (mode === "anime" ? 24 : MINUTES_A_CHAPTER)), 0);
}

/** The series the hero opens on: the one watched last that has something next, else the newest with a file waiting, else the first. */
export function pickUp(items: ReadonlyArray<LibraryItem>): LibraryItem | undefined {
	const recent = sortShelf(items, "recent", "all");
	const going = recent.filter((item) => item.status === "current" || item.status === "repeating");
	return going.find((item) => item.lastActivityAt !== null && item.next) ?? going.find((item) => item.waiting > 0) ?? going[0] ?? recent[0];
}

/** The series you are on with the least left of it. `null` when none has a known end. */
export function closest(items: ReadonlyArray<LibraryItem>): LibraryItem | null {
	const going = items.filter(({ status }) => status === "current" || status === "repeating");
	return sortShelf(going, "nearest", "all").find((item) => Number.isFinite(leftOf(item))) ?? null;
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
	const { totalUnits, counted: kind } = item;
	const ended = totalUnits !== null && done >= totalUnits;
	return {
		...item,
		done,
		next: ended ? null : { unitId: 0, kind, number: done + 1, title: null, fileId: null, fraction: 0, positionS: null, durationS: null, of: null },
	};
}

/** Two colours for a spine. A cover's colour can be anything and the names on it are white, so both are mixed with black. */
export function spineColors(item: LibraryItem): { top: string; foot: string } {
	const color = item.coverColor ?? "var(--primary)";
	return { top: `color-mix(in oklab, ${color} 50%, black)`, foot: `color-mix(in oklab, ${color} 30%, black)` };
}
