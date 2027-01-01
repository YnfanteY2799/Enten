import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { LibraryNames } from "@/stores/settingsStore.ts";
import type { NextAiring, SeriesCandidate, SeriesCard, SeriesRef } from "@/api/Search/index.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { Mode } from "@/types/common.ts";

export type ListStatus = "current" | "planning" | "completed" | "paused" | "dropped" | "repeating";
export type UnitKind = "episode" | "chapter" | "volume" | "special";

/** What Play opens: the unit in progress, else the first that is not done. */
export type NextUnit = {
	unitId: number;
	kind: UnitKind;
	number: number;
	title: string | null;
	/** `null`: it is not on this computer. */
	fileId: number | null;
	fraction: number;
	positionS: number | null;
	durationS: number | null;
	/** Another series that goes in this place of this one (D-93). */
	of: Guest | null;
};

/** A series that has a place in another, or the other one. */
export type Guest = { seriesId: number; title: string };

/** Something that goes after a number: a special of the series by its unit, or another series. */
export type Placed = { id: number; after: number; unitId: number | null; series: Guest | null; done: boolean; next: NextUnit | null };

/** A series of the library (`docs/reference/ipc.md`). Times are Unix milliseconds. */
export type LibraryItem = {
	seriesId: number;
	seriesRef: SeriesRef | null;
	mode: Mode;
	title: string;
	titleRomaji: string;
	titleNative: string | null;
	/** The title the user gave it, which is what `title` is then. */
	titleUser: string | null;
	titleEnglish: string | null;
	/** The user's own, else AniList's. */
	cover: string | null;
	anilistCover: string | null;
	coverColor: string | null;
	banner: string | null;
	format: string | null;
	year: number | null;
	/** AniList's word: `WINTER`, `SPRING`… */
	season: string | null;
	/** Who made it: the studio of an anime, the author of a manga. */
	studio: string | null;
	/** AniList's, 0–100. `null` until it was asked for. */
	averageScore: number | null;
	/** How long an episode is. */
	minutes: number | null;
	genres: Array<string>;
	tags: Array<string>;
	/** The categories it is in (D-88), and its place in each. */
	categories: Array<InCategory>;
	/** AniList's status: `RELEASING`, `FINISHED`… */
	airing: string | null;
	status: ListStatus;
	/** 0–10. */
	score: number | null;
	/** Its place among the favorites. `null`: not one. */
	favorite: number | null;
	plan: { position: number; starred: boolean } | null;
	/** How often it was watched or read again to the end (D-93). */
	repeats: number;
	/** It is being watched or read again since then. */
	againSince: number | null;
	totalUnits: number | null;
	/** What it is counted in. */
	counted: UnitKind;
	/** What most of its videos are (D-93): `1080p`, `dual` … */
	marks: ReadonlyArray<string>;
	/** Numbers left out between the first and the last one that is here or done (D-93). */
	gaps: ReadonlyArray<number>;
	/** How many are out, as far as Enten knows them. */
	out: number;
	done: number;
	onDisk: number;
	/** On disk and not watched or read: the badge. */
	waiting: number;
	/** Filler and recaps that are passed over, and not begun (F27). They are not in `next`, `gaps` and `waiting`. */
	skipped: number;
	bytes: number;
	next: NextUnit | null;
	/** How many can be watched or read one after another from `next` on. Their numbers follow each other. */
	ready: number;
	nextAiring: NextAiring | null;
	lastAiredAt: number | null;
	lastActivityAt: number | null;
	addedAt: number;
	startedAt: number | null;
	completedAt: number | null;
	/** The day the user wants to be done by. */
	finishBy: number | null;
	/** The user's private note. */
	note: string | null;
	/** Kept out of the card of its story (D-88). */
	apart: boolean;
	/** What is shared of it, the last one started first. */
	shares: Array<LibraryShare>;
};

export type InCategory = { id: number; position: number };

/** A shelf the user fills by hand (D-88). */
export type Category = {
	id: number;
	mode: Mode;
	name: string;
	/** `mine`, or one of `library.sort`. */
	sort: string;
	/** A series that joins the library goes in it. One a mode. */
	takesNew: boolean;
	/** Out of sight, with its series, until the PIN or Windows Hello (D-93). */
	hidden: boolean;
	count: number;
};

/** `count`: hidden categories of the mode, `null` while they are out of sight. Without a `pin` they are always `shown`. */
export type HiddenStatus = { shown: boolean; pin: boolean; passkey: boolean; count: number | null };

/** A torrent that shares files of a series from the library. */
export type LibraryShare = {
	torrentId: number;
	name: string;
	paused: boolean;
	/** Made with *Share* from a file here. Else it is the torrent that brought the files. */
	made: boolean;
	/** The library files in it. */
	fileIds: Array<number>;
};

export type LibraryFile = {
	id: number;
	path: string;
	name: string;
	bytes: number;
	missing: boolean;
	origin: "download" | "manual" | "import";
	resolution: string | null;
	group: string | null;
	unitTo: number | null;
	/** Of the torrent that brought it. Only on the page of a series. */
	infohash: string | null;
	/** What it speaks and how it looks (D-93): `1080p`, `dual` … Empty until it was looked at. */
	marks: ReadonlyArray<string>;
	/** What stops it from playing to its end. */
	problem: "broken" | "cut" | "holes" | null;
	/** The address of a picture out of the video (D-93). Only on the page of a series. */
	still: string | null;
	/** When it came to this computer, in Unix ms. Only on the page of a series, and `null` for one that was here before Enten kept it. */
	addedAt: number | null;
};

/** What the check of the files can say of one (D-93). */
export type ProblemKind = "broken" | "cut" | "holes" | "short" | "long" | "silent" | "audio" | "subs";

export type HealthFile = {
	seriesId: number;
	unitId: number | null;
	kind: UnitKind | null;
	number: number | null;
	file: LibraryFile;
	problems: ReadonlyArray<{ kind: ProblemKind; detail: string | null }>;
	durationS: number | null;
	expectedS: number | null;
	/** Languages, as `ja`. */
	audio: ReadonlyArray<string>;
	subs: ReadonlyArray<string>;
	/** The user said that it is fine. */
	fine: boolean;
};

/** `able`: false when this copy of Enten cannot look into videos. */
export type Health = { checked: number; total: number; running: boolean; able: boolean; files: ReadonlyArray<HealthFile> };

/** A file of an episode that is here more than once. `shared`: now, or when sharing was paused. */
export type DuplicateFile = LibraryFile & { shared: boolean };

/** An episode, a chapter or a volume with more than one file (F40), or a chapter that a volume has too. */
export type Duplicate = {
	seriesId: number;
	unitId: number;
	kind: UnitKind;
	number: number;
	/** The file it proposes to keep. For a chapter that a volume has, that volume: it is not one of `files`. */
	keep: number;
	/** The user said that all of them stay. */
	keepBoth: boolean;
	/** The best first. */
	files: Array<DuplicateFile>;
	/** The volume that has this chapter inside. */
	within: number | null;
};

/** A file that is not where it was (F60). `from`: the download that brought it, or a release that has to be found. */
export type RemovedSeries = {
	seriesId: number;
	title: string;
	cover: string | null;
	coverColor: string | null;
	year: number | null;
	status: ListStatus;
	score: number | null;
	/** Episodes or chapters that were watched or read. */
	done: number;
	removedAt: number;
	/** Its files that are still on this computer. */
	files: number;
};

export type LostFile = {
	seriesId: number;
	/** `null` for a file that is no episode, chapter or volume. */
	unitId: number | null;
	kind: UnitKind | null;
	number: number | null;
	file: LibraryFile;
	from: "torrent" | "search";
};

/** `freed`: what the bin holds of them now. */
export type Cleaned = { removed: number; freed: number };

/** A file whose series Enten is not sure of. A chapter made of images is one, named after its folder. */
export type UnsortedFile = { file: LibraryFile; parsed: ParsedRelease; candidates: Array<SeriesCandidate> };

export type Progress = {
	unitId: number;
	positionS: number | null;
	page: number | null;
	pages: number | null;
	/** 0 to 1. */
	fraction: number;
	completed: boolean;
	completedAt: number | null;
	updatedAt: number;
};

export type UnitState = "watched" | "in_progress" | "on_disk" | "downloading" | "upcoming" | "missing";

/** An episode, a chapter or a volume, whether it is here or not. */
/** What the user says an episode is (F27, F76). `mixed`: some of it is in the manga. */
export type UnitMarker = "canon" | "mixed" | "filler" | "recap";

export type Unit = {
	id: number;
	kind: UnitKind;
	number: number;
	/** The volume a chapter is in, when a file said so. */
	volume: number | null;
	title: string | null;
	airedAt: number | null;
	durationS: number | null;
	state: UnitState;
	progress: Progress | null;
	file: LibraryFile | null;
	download: { kind: "torrent" | "direct"; id: number; fraction: number } | null;
	marker: UnitMarker | null;
	/** It is passed over, and was not begun (F27). */
	skipped: boolean;
};

/** `relation`: AniList's word, such as `SEQUEL`. */
export type SeriesRelation = { relation: string; series: SeriesCard };

/** The same story in the other mode (F53). `coveredThrough`: the last chapter the anime tells. `at`: the last number done in `seriesId`, the other one. */
export type SeriesLink = { seriesId: number; coveredThrough: number; at: number | null; finished: boolean };

/** A part of the story of a series (D-88). `relation` is empty for the series itself. `apart`: a spin-off, another version, or one kept apart. `anilistId`: only AniList says what belongs together, so the order is kept by its numbers. */
export type StoryPart = { anilistId: number; relation: string; series: SeriesCard; apart: boolean };

/** Series of the library that are one story, in order: two or more. `id` is one of them. */
export type Franchise = { id: number; title: string; seriesIds: Array<number> };

/** What people who liked a series say to try. `votes`: how many more say yes than no. `status`: where it is on the shelf already. */
export type TryNext = { votes: number; status: ListStatus | null; series: SeriesCard };

/** `into`: numbers of the other series are here. `out`: numbers of this one are there. */
export type SeriesPart = {
	id: number;
	kind: "merge" | "split";
	way: "into" | "out";
	seriesId: number;
	seriesRef: SeriesRef | null;
	title: string;
	titleRomaji: string;
	unit: UnitKind;
	/** As this series counts them. Without `last` it goes on to the next part, or to the end. */
	first: number;
	last: number | null;
	/** The number the first of them has in the other series. */
	there: number;
};

/** What putting together, splitting or taking apart did: `seriesId` has them now. */
export type Parted = { partId: number; seriesId: number; files: number };

export type SeriesDetail = {
	mode: Mode;
	series: SeriesCard;
	inLibrary: LibraryItem | null;
	/** A series can be one without being in the library. */
	favorite: boolean;
	synopsis: string | null;
	author: string | null;
	synonyms: Array<string>;
	/** 0–100. */
	averageScore: number | null;
	/**
	 * `asking`: newer facts are on their way and arrive with `enten:library-changed`. `failed`: the main tracker did not answer.
	 * `unknown`: it does not have the series, or nobody can say which one it is. The page offers to pick it.
	 */
	freshness: "fresh" | "asking" | "failed" | "unknown";
	/** Who told what is shown. `null`: it is from the files. */
	factsFrom: SeriesRef["provider"] | null;
	/** What each tracker calls it, as far as that is known. */
	ids: Array<SeriesRef>;
	folder: string | null;
	bytes: number;
	player: string | null;
	/** Whether filler and recaps are passed over here. `null`: as in the settings. */
	skipFiller: boolean | null;
	/** What its progress is counted in: chapters, or volumes when only those are kept. */
	counted: UnitKind;
	units: Array<Unit>;
	/** Files that are no episode or chapter: openings, artbooks. */
	extras: Array<LibraryFile>;
	/** The entries that are one series with this one here, and the numbers of it that are another one (D-93). */
	parts: Array<SeriesPart>;
	/** What goes after one of its numbers, in order (D-93). */
	placed: Array<Placed>;
	/** The place this one has in another series. */
	placedIn: { after: number; series: Guest } | null;
	/** The whole story in the order to watch or read it, then what is apart from it. Empty when there is only this one. */
	story: Array<StoryPart>;
	/** Same mode. Also has the ones next to it in `story`. */
	related: Array<SeriesRelation>;
	/** The other mode: opening one switches mode. */
	adaptations: Array<SeriesRelation>;
	/** Where the anime ends in the manga, for the adaptations the user said it of (F53). */
	links: Array<SeriesLink>;
	/** Same mode, the most votes first. Nothing you finished or dropped. */
	recommended: Array<TryNext>;
	/** Only after two weeks away. */
	previously: { unit: { kind: UnitKind; number: number }; at: number; recent: Array<{ number: number; title: string | null }> } | null;
};

/** `original`: the magnet it came from. `new`: a torrent made from the file. `leftOut`: files of a private tracker that are not in it. */
export type ShareLink = { magnet: string; torrentId: number; kind: "original" | "new"; leftOut: number };

/** `enten:share-progress`: bytes read while a link for a whole series is made. */
export type ShareProgress = { seriesId: number; done: number; total: number };

/** A folder of the library (D-88). `main`: new series are filed there. `online`: false while its drive is away. */
export type LibraryFolder = {
	mode: Mode;
	path: string;
	main: boolean;
	online: boolean;
	/** A chapter made of images counts as one. */
	files: number;
	/** The series that have files here. */
	series: number;
	bytes: number;
	freeBytes: number | null;
};

/** `offline`: folders that could not be reached. Nothing in them was marked missing. */
export type ScanSummary = { added: number; missing: number; unsorted: number; offline: Array<Mode> };

/** Files that are about to come into the library, of one series or with one name. `AddGroup` in `src-tauri/src/library/adding.rs`. */
export type AddGroup = {
	/** The files, a chapter made of images as its folder, and the subtitles that go along. */
	paths: Array<string>;
	/** Without the subtitles. */
	files: number;
	/** They are in a folder of the library: only their series can change. */
	inLibrary: boolean;
	/** The name the files say. */
	title: string;
	guess: SeriesCard | null;
	candidates: Array<SeriesCandidate>;
	units: Array<{ kind: UnitKind; number: number; have: boolean }>;
	bytes: number;
};

/** What was dropped. `refused` has the first ones of what does not go in, and `otherMode` counts those that are of the other mode. */
export type AddLook = { groups: Array<AddGroup>; refused: Array<{ path: string; reason: string }>; refusedCount: number; otherMode: number };

/** `seriesRef: null`: they wait in *Unsorted*. */
export type AddPick = { paths: ReadonlyArray<string>; seriesRef: SeriesRef | null };

/** `LibraryJob` in `src-tauri/src/library/job.rs`: the one long job of the library (D-88). */
export type LibraryJob = {
	kind: "move" | "rebuild" | "tidy" | "add";
	mode: Mode;
	/** `waiting`: Enten ended before it did. Never a rebuild: that is all or nothing. */
	state: "running" | "done" | "stopped" | "failed" | "waiting";
	/** A chapter made of images counts as one. */
	done: number;
	total: number;
	bytes: number;
	totalBytes: number;
	/** The file it is at. */
	name: string | null;
	/** What could not go, or what a rebuild has to say: the first 200 of them. */
	left: Array<JobLeft>;
	leftCount: number;
	/** Only of a rebuild that is done. */
	found?: JobFound | null;
};

/** `was` and `now`: only of a file that a rebuild gave another series or episode. */
export type JobLeft = { path: string; reason: string; was?: JobSpot; now?: JobSpot };

export type JobSpot = { series: string; kind: UnitKind | null; number: number | null; to: number | null };

/** `moved`: of another series or episode now. `kept`: nothing said their series again, so they have the one they had. */
export type JobFound = { files: number; series: number; moved: number; unsorted: number; kept: number };

/** `enten:library-changed`. `binned`: a volume that arrived, and how many loose chapters it took the place of. */
export type LibraryChanged = {
	mode: Mode;
	seriesIds: Array<number>;
	binned?: { seriesId: number; title: string; volume: number; chapters: number };
};

/** Everything the library answers is under this key, by mode. `enten:library-changed` makes it stale. */
export const LIBRARY_KEY = "library";

export function libraryListOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "list"] as const,
		queryFn: () => invoke<Array<LibraryItem>>("library_list", { mode }),
		// It is a read on this computer: asking again changes nothing, and the page would wait seven seconds to say why.
		retry: false,
	});
}

export function libraryUnsortedOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "unsorted"] as const,
		queryFn: () => invoke<Array<UnsortedFile>>("library_unsorted", { mode }),
		retry: false,
	});
}

/** The files the user said are no series. */
export function libraryLeftOutOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "leftOut"] as const,
		queryFn: () => invoke<Array<UnsortedFile>>("library_unsorted", { mode, leftOut: true }),
		retry: false,
	});
}

export function duplicatesOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "duplicates"] as const,
		queryFn: () => invoke<Array<Duplicate>>("duplicates_list", { mode }),
		retry: false,
	});
}

export function libraryFoldersOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "folders"] as const,
		queryFn: () => invoke<Array<LibraryFolder>>("library_folders", { mode }),
		retry: false,
	});
}

export function categoriesOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "categories"] as const,
		queryFn: () => invoke<Array<Category>>("categories_list", { mode }),
		retry: false,
	});
}

/** What belongs together. Parts AniList has not named yet arrive later, with `enten:library-changed`. */
export function franchisesOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "franchises"] as const,
		queryFn: () => invoke<Array<Franchise>>("franchise_groups", { mode }),
		retry: false,
	});
}

/** `apart`: its own card. `order`: the AniList ids of its story in your order, or `null` for by date again. */
export function franchiseSet(seriesId: number, change: { apart?: boolean; order?: ReadonlyArray<number> | null }): Promise<null> {
	return invoke<null>("franchise_set", { seriesId, ...change });
}

/** Makes a category, or changes the one with this `id`. Errors: `name_taken`. */
export function categorySave(change: { id?: number; mode: Mode; name: string; sort?: string; takesNew?: boolean; hidden?: boolean }): Promise<Category> {
	return invoke<Category>("category_save", change);
}

export function hiddenOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "hidden"] as const,
		queryFn: () => invoke<HiddenStatus>("hidden_status", { mode }),
		retry: false,
	});
}

/** Shows the hidden categories until Enten locks. `null`: Windows Hello asks. Errors: `wrong_secret`, `wait`, `not_verified`. */
export function hiddenShow(pin: string | null): Promise<null> {
	return invoke<null>("hidden_show", { pin });
}

export function hiddenHide(): Promise<null> {
	return invoke<null>("hidden_hide");
}

/** Its series stay in the library. */
export function categoryRemove(id: number): Promise<null> {
	return invoke<null>("category_remove", { id });
}

export function categoriesReorder(mode: Mode, ids: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("categories_reorder", { mode, ids });
}

/** Puts series in it, at the end, or takes them out. All of them or none. */
export function categoryPut(id: number, seriesIds: ReadonlyArray<number>, on: boolean): Promise<null> {
	return invoke<null>("category_put", { id, seriesIds, on });
}

/** The order the user gave it. */
export function categoryArrange(id: number, seriesIds: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("category_arrange", { id, seriesIds });
}

/** To the recycle bin only, and all of them or none: one file of each episode always stays. */
export function duplicatesClean(fileIds: ReadonlyArray<number>): Promise<Cleaned> {
	return invoke<Cleaned>("duplicates_clean", { fileIds });
}

/** *Keep both*: its files are not offered again. */
export function duplicatesKeep(unitId: number, keep: boolean): Promise<null> {
	return invoke<null>("duplicates_keep", { unitId, keep });
}

/** Looks again while files are being checked. */
/** One time something was done. `marked`: by hand, with others, so `at` is when it was marked. */
export type SeenAt = { kind: UnitKind; number: number; at: number; marked: boolean; player: string | null };

/** The first of `rewatches` is the second time. `seen`: the last one first. */
export type SeriesHistory = { rewatches: ReadonlyArray<{ startedAt: number; finishedAt: number | null }>; seen: ReadonlyArray<SeenAt> };

export function seriesHistoryOptions(mode: Mode, seriesId: number) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "history", seriesId] as const,
		queryFn: () => invoke<SeriesHistory>("series_history", { seriesId }),
		retry: false,
	});
}

/** What is watched or read of a series and still on this computer. `at`: the last time. `shared`: how many of the files are shared now. */
export type SeenFiles = { seriesId: number; fileIds: ReadonlyArray<number>; bytes: number; at: number | null; shared: number };

/** For *Free up space* (D-93), the most bytes first. `filesBin` takes the ids. */
export function spaceOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "space"] as const,
		queryFn: () => invoke<ReadonlyArray<SeenFiles>>("space_list", { mode }),
		retry: false,
	});
}

/** An episode of the play queue (D-93). `fileId`: `null` while it is not on this computer. */
export type Queued = {
	unitId: number;
	seriesId: number;
	series: string;
	cover: string | null;
	coverColor: string | null;
	kind: UnitKind;
	number: number;
	title: string | null;
	fileId: number | null;
	fraction: number;
	positionS: number | null;
	durationS: number | null;
};

/** A series that does not simply follow the spoiler shield of the settings (F46). `shield`: its own word. `known`: it was finished before. */
export type SeriesShield = { seriesId: number; shield: boolean | null; known: boolean };

export function shieldsOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "shields"] as const,
		queryFn: () => invoke<ReadonlyArray<SeriesShield>>("spoilers_list", { mode }),
		retry: false,
	});
}

/** `null`: as in the settings. */
export function seriesSetShield(id: number, shield: boolean | null): Promise<null> {
	return invoke<null>("series_set_spoilers", { id, shield });
}

/** Episodes of an anime. `null` takes the mark away. Errors: `not_found`. */
export function unitsSetMarker(ids: ReadonlyArray<number>, marker: UnitMarker | null): Promise<null> {
	return invoke<null>("units_set_marker", { ids, marker });
}

/** The last chapter an anime tells of its manga, from the page of either. `null` forgets it. Errors: `not_found`, `invalid_args`. */
export function seriesLinkSet(id: number, other: number, coveredThrough: number | null): Promise<null> {
	return invoke<null>("series_link_set", { id, other, coveredThrough });
}

/** Whether filler and recaps of a series are passed over. `null`: as in the settings. */
export function seriesSetSkip(id: number, skip: boolean | null): Promise<null> {
	return invoke<null>("series_set_skip", { id, skip });
}

/** The small pictures along the bar of the player (D-93): the one of a moment is at `base` and the number of its step. */
export type BarFrames = { base: string; stepS: number; count: number };

/** Asking also begins to make them, coarse to fine. `null`: they are off. Errors: `not_found`. */
export const barFramesOptions = (fileId: number) =>
	queryOptions({
		queryKey: ["bar-frames", fileId] as const,
		queryFn: () => invoke<BarFrames | null>("frames_ask", { fileId }),
		staleTime: 0,
		retry: false,
	});

/** Only anime has one. */
export const queueOptions = queryOptions({
	queryKey: [LIBRARY_KEY, "anime", "queue"] as const,
	queryFn: () => invoke<ReadonlyArray<Queued>>("queue_list"),
	retry: false,
});

/** At the end, or `first`: before all the others. One that is in it moves. Errors: `queue_full`. */
export function queueAdd(unitIds: ReadonlyArray<number>, first: boolean): Promise<null> {
	return invoke<null>("queue_add", { unitIds, first });
}

/** The whole queue in its new order. What is left out leaves it. */
export function queueSet(unitIds: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("queue_set", { unitIds });
}

/** When what was watched goes to the recycle bin (D-93). `keep`: so many of the last ones stay. `never`: nothing goes, whatever a wider rule says. */
export type CleanupRule = { never: boolean; days: number; keep: number };

/** Of a series, of a category, or of the whole mode when both are `null`. */
export type CleanupScope = { seriesId: number | null; collectionId: number | null };

export type Cleanup = {
	rules: ReadonlyArray<CleanupRule & CleanupScope & { name: string | null }>;
	/** In the last 90 days, the last one first. */
	went: ReadonlyArray<{ seriesId: number; title: string; name: string; bytes: number; at: number }>;
	/** Once a week, until it was seen. */
	note: { files: number; bytes: number; since: number } | null;
};

/** What a rule would take now, the most bytes first. */
export type CleanupLook = { files: number; bytes: number; series: ReadonlyArray<{ seriesId: number; files: number; bytes: number }> };

export function cleanupOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "cleanup"] as const,
		queryFn: () => invoke<Cleanup>("cleanup_list", { mode }),
		retry: false,
	});
}

export function cleanupLookOptions(mode: Mode, scope: CleanupScope, rule: CleanupRule) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "cleanup-look", scope, rule] as const,
		queryFn: () => invoke<CleanupLook>("cleanup_look", { mode, ...scope, rule }),
		retry: false,
		gcTime: 0,
	});
}

/** `null` takes the rule away. It is followed two minutes later, then every hour. */
export function cleanupSet(mode: Mode, scope: CleanupScope, rule: CleanupRule | null): Promise<null> {
	return invoke<null>("cleanup_set", { mode, ...scope, rule });
}

/** The weekly note was seen. */
export function cleanupTold(mode: Mode): Promise<null> {
	return invoke<null>("cleanup_told", { mode });
}

export function healthOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "health"] as const,
		queryFn: () => invoke<Health>("health_list", { mode }),
		retry: false,
		refetchInterval: ({ state }) => (state.data?.running ? 2_000 : false),
	});
}

/** Looks at every file of a mode again. */
export function healthCheck(mode: Mode): Promise<null> {
	return invoke<null>("health_check", { mode });
}

export function healthFine(fileIds: ReadonlyArray<number>, fine: boolean): Promise<null> {
	return invoke<null>("health_fine", { fileIds, fine });
}

/** Files to the recycle bin, with their subtitles. What was watched stays watched. */
export function filesBin(fileIds: ReadonlyArray<number>): Promise<Cleaned> {
	return invoke<Cleaned>("files_bin", { fileIds });
}

/** A track in a video. `lang` as the file writes it: `jpn`, `es-419`. */
export type MediaLine = { lang: string | null; title: string | null; codec: string | null };

export type VideoDetails = {
	durationS: number | null;
	width: number | null;
	height: number | null;
	codec: string | null;
	depth: number | null;
	hdr: string | null;
	audio: ReadonlyArray<MediaLine>;
	/** Only the ones inside it. */
	subs: ReadonlyArray<MediaLine>;
};

export type FileDetails = {
	id: number;
	path: string;
	name: string;
	/** Of all its pages, for a chapter made of images. */
	bytes: number;
	addedAt: number | null;
	group: string | null;
	pages: number | null;
	/** `null` until it was looked at. */
	video: VideoDetails | null;
	/** Subtitles with the name of the video. `id`: `null` for one that was not scanned yet. */
	beside: ReadonlyArray<{ id: number | null; name: string; lang: string | null }>;
};

/** For *File details* (§6.15). */
export function fileDetailsOptions(mode: Mode, fileId: number) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "file", fileId] as const,
		queryFn: () => invoke<FileDetails>("file_details", { fileId }),
		retry: false,
	});
}

/** `lang`: as `es`. `null` when nobody said. */
export type NewSubtitle = { path: string; lang: string | null };

/** Why a subtitle did not go in. `no_video`: the page says so when the video of its episode is gone. Anything else is what the computer said. */
export type SubtitleReason =
	"already_there" | "type_mismatch" | "not_subtitle" | "no_permission" | "file_missing" | "disk_full" | "in_use" | "threat" | "not_checked" | "no_video";

export type SubtitleLeft = { path: string; reason: string };

/** `fileIds`: what went in, for *Undo* with `filesBin`. */
export type AddedSubtitles = { added: number; fileIds: ReadonlyArray<number>; left: ReadonlyArray<SubtitleLeft> };

/** Copies subtitles beside a video of the library, with its name (§6.15). */
export function subtitleAdd(fileId: number, files: ReadonlyArray<NewSubtitle>): Promise<AddedSubtitles> {
	return invoke<AddedSubtitles>("subtitle_add", { fileId, files });
}

export function lostOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "lost"] as const,
		queryFn: () => invoke<Array<LostFile>>("lost_list", { mode }),
		retry: false,
		// A download that was getting one back can be taken away on another screen, and then it is lost again.
		refetchOnMount: "always",
	});
}

/** What was taken out of the library, the last one first, 200 at most. Without the ones that went with a folder, or into another series. */
export function removedOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "removed"] as const,
		queryFn: () => invoke<Array<RemovedSeries>>("library_removed", { mode }),
		retry: false,
		refetchOnMount: "always",
	});
}

/** Puts a removed series back as it was. Its files are not touched: one in the recycle bin stays there. */
export function libraryRestore(seriesId: number): Promise<null> {
	return invoke<null>("library_restore", { seriesId });
}

/** Downloads these files again from the torrents that brought them. `search`: the units that need *Get missing*. */
export function lostRestore(fileIds: ReadonlyArray<number>): Promise<{ started: number; search: Array<number> }> {
	return invoke("lost_restore", { fileIds });
}

/** *I deleted them*: off the list. */
export function lostForget(fileIds: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("lost_forget", { fileIds });
}

/** What is in it is found by the scan that follows. Answers with every folder of the mode. */
export function libraryFolderAdd(mode: Mode, path: string): Promise<Array<LibraryFolder>> {
	return invoke<Array<LibraryFolder>>("library_folder_add", { mode, path });
}

/** Deletes nothing on the disk. Adding the folder again brings its series back as they were. */
export function libraryFolderRemove(mode: Mode, path: string): Promise<Array<LibraryFolder>> {
	return invoke<Array<LibraryFolder>>("library_folder_remove", { mode, path });
}

export type InfoCleared = {
	removed: number;
	/** Could not be deleted. */
	left: number;
	/** Folders of the library that are not connected. */
	offline: number;
};

/** Deletes the `.enten/series.json` that Enten wrote, of both modes. Nothing else. Errors: `job_running`. */
export function libraryInfoClear(): Promise<InfoCleared> {
	return invoke<InfoCleared>("library_info_clear");
}

/** Reads every file of a mode again as if it were new. It answers when it has started. Errors: `job_running`, also while a move waits to go on. */
export function libraryRebuild(mode: Mode): Promise<null> {
	return invoke<null>("library_rebuild", { mode });
}

/** How files would be called. `paths` are below the library folder: files of this library, or an example while there are none. `error`: why it cannot be used. */
export type NamePreview = {
	kind: keyof LibraryNames;
	paths: ReadonlyArray<string>;
	error: "no_title" | "no_number" | "bad_path" | "not_read_back" | "unknown_piece" | null;
};

/** Saves nothing. */
export function libraryNamesPreview(names: LibraryNames): Promise<ReadonlyArray<NamePreview>> {
	return invoke<ReadonlyArray<NamePreview>>("library_names_preview", { names });
}

/** A line of *Tidy names*: something the templates would call something else. */
export type TidyFile = {
	/** The file, the first page of a chapter made of images, or the first of the extras of a series: those are one line. */
	fileId: number;
	seriesId: number;
	title: string;
	/** Below the library folder, with `/`. */
	from: string;
	to: string;
	/** Enten put it where it is. The others are the user's. */
	ticked: boolean;
	/** Why it cannot be renamed: qBittorrent may still use it, or its folder is not connected. */
	locked: "qbittorrent" | "folder_offline" | null;
	/** Subtitles that go with it. */
	along: number;
	/** More than one only for extras. */
	count: number;
};

/** The last *Tidy names*, while there is something of it to put back. */
export type TidyUndo = { files: number; mode: Mode; at: number };

/** `seriesIds`: only these. `null`: the whole mode. */
export function tidyOptions(mode: Mode, seriesIds: ReadonlyArray<number> | null) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "tidy", seriesIds] as const,
		queryFn: () => invoke<{ files: Array<TidyFile>; undo: TidyUndo | null }>("tidy_list", { mode, seriesIds }),
		retry: false,
		gcTime: 0,
		// The templates can have changed, and other screens rename and move files.
		refetchOnMount: "always",
	});
}

/** Gives these lines their new names. It answers when it has started. Errors: `job_running`, also while a move waits to go on. */
export function tidyRun(fileIds: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("tidy_run", { fileIds });
}

/** Every old name back. It answers when it is done. `left`: could not go back now, and can be tried again. */
export function tidyUndo(): Promise<{ restored: number; left: number }> {
	return invoke("tidy_undo");
}

/** The main folder of a mode. `move`: its files follow, and `enten:library-job` says how far they are. `keep`: the old one stays as one more folder. */
export function libraryFolderSet(mode: Mode, path: string, old: "move" | "keep"): Promise<null> {
	return invoke<null>("library_folder_set", { mode, path, old });
}

/** Moves the files of these series to another folder of the library. It answers when it has started. */
export function libraryMove(seriesIds: ReadonlyArray<number>, to: string): Promise<null> {
	return invoke<null>("library_move", { seriesIds, to });
}

/** The job that is running, or one that did not get to its end. */
/** What was dropped, by series. Nothing is changed. `enten:add-look` says how far it is. Without paths it only ends the look before. */
export function libraryAddLook(mode: Mode, paths: ReadonlyArray<string>): Promise<AddLook> {
	return invoke<AddLook>("library_add_look", { mode, paths });
}

/** It answers when it has started: `enten:library-job` says how it goes. Files that are in the library already only get their series, without a job. */
export function libraryAdd(mode: Mode, groups: ReadonlyArray<AddPick>, how: "copy" | "move"): Promise<null> {
	return invoke<null>("library_add", { mode, groups, how });
}

export function libraryJob(): Promise<LibraryJob | null> {
	return invoke<LibraryJob | null>("library_job");
}

/** One that is not running any more is let go: it is not offered again. */
export function libraryJobStop(): Promise<null> {
	return invoke<null>("library_job_stop");
}

export function libraryJobResume(): Promise<null> {
	return invoke<null>("library_job_resume");
}

/** *Scan now*. It answers within about ten seconds; names AniList still has to answer arrive later, as `enten:library-changed`. */
export function libraryScan(mode: Mode): Promise<ScanSummary> {
	return invoke<ScanSummary>("library_scan", { mode });
}

/** *Pick series*, remembered for the names of these files. Also corrects files that have the wrong one. */
export function libraryMatch(mode: Mode, fileIds: ReadonlyArray<number>, seriesRef: SeriesRef): Promise<{ seriesId: number; linked: number; filed: number }> {
	return invoke("library_match", { mode, fileIds, seriesRef });
}

/** *Not a series*: these files are not asked about again. With `out: false` they are. Says how many went along. */
export function libraryLeaveOut(mode: Mode, fileIds: ReadonlyArray<number>, out: boolean): Promise<number> {
	return invoke<number>("library_leave_out", { mode, fileIds, out });
}

/** The entry goes on inside this series. Its first number becomes `start`, or the one after the last. */
export function seriesMerge(seriesId: number, seriesRef: SeriesRef, start: number | null): Promise<Parted> {
	return invoke("series_merge", { seriesId, seriesRef, start });
}

/** The numbers `first` to `last` of this series are the entry, where the first of them is `start`. */
export function seriesSplit(seriesId: number, seriesRef: SeriesRef, range: { first: number; last: number | null; start: number }): Promise<Parted> {
	return invoke("series_split", { seriesId, seriesRef, ...range });
}

/** Takes one of the two back, with what came later. */
export function seriesPartUndo(partId: number): Promise<Parted> {
	return invoke("series_part_undo", { partId });
}

/** Puts a special (`unitId`) or another series (`guestId`) after a number of a series, or takes it out with `null`. 0: before the first. */
export function placementSet(hostId: number, piece: { unitId: number } | { guestId: number }, after: number | null): Promise<void> {
	return invoke("placement_set", { hostId, unitId: null, guestId: null, ...piece, after });
}

/** `json` keeps everything, `csv` opens in a spreadsheet, `mal` is the XML of MyAnimeList, with one mode a file. */
export type ListFormat = "json" | "csv" | "mal";

export type ListExported = { path: string; series: number; left: Array<string> };

/** What a file has, before anything is written. `toAsk`: AniList has to say which series they are. `nameless`: no id, so they are left out. */
export type ListLook = { format: ListFormat; total: number; anime: number; manga: number; known: number; toAsk: number; nameless: Array<string> };

/** `before`: the library as it was, as a file, when the list was to win. */
export type ListImported = { added: number; changed: number; kept: number; left: Array<string>; before: string | null };

export function libraryExport(path: string, format: ListFormat, modes: ReadonlyArray<Mode>): Promise<ListExported> {
	return invoke("library_export", { path, format, modes });
}

export function libraryImportLook(path: string): Promise<ListLook> {
	return invoke("library_import_look", { path });
}

/** `replace`: the list goes over what is there. Without it only new series are added. Tells `enten:list-progress`. */
export function libraryImport(path: string, replace: boolean): Promise<ListImported> {
	return invoke("library_import", { path, replace });
}

/** What is left out stays as it is. `null` takes the score, the user's own title, the date or the note away. */
export type LibraryChange = {
	status?: ListStatus;
	score?: number | null;
	/** Only for showing: folders, matching and searches keep AniList's. */
	title?: string | null;
	/** All of them. */
	tags?: ReadonlyArray<string>;
	startedAt?: number | null;
	completedAt?: number | null;
	finishBy?: number | null;
	/** Up to 2000 characters. */
	note?: string | null;
	/** 0–999. */
	repeats?: number;
};

export function librarySet(seriesId: number, change: LibraryChange): Promise<LibraryItem> {
	return invoke<LibraryItem>("library_set", { seriesId, ...change });
}

/** What `library_set_many` changes in each of them (F71). A tag that is there already, or is not, is left alone. */
export type ManyChange = {
	status?: ListStatus;
	addTags?: ReadonlyArray<string>;
	removeTags?: ReadonlyArray<string>;
	favorite?: boolean;
	/** Out of the library. Files, progress and history stay. */
	remove?: boolean;
};

/** All of them or none. It answers with the ones that are still in the library. */
export function librarySetMany(seriesIds: ReadonlyArray<number>, change: ManyChange): Promise<Array<LibraryItem>> {
	return invoke<Array<LibraryItem>>("library_set_many", { seriesIds, ...change });
}

/** F128: the user's own cover, a JPEG as base64 of at most 600 × 900 and 400 KB, with its colour. `null` brings AniList's back. */
export function seriesCoverSet(seriesId: number, image: string | null, color?: string): Promise<null> {
	return invoke<null>("series_cover_set", { seriesId, image, color });
}

/** Progress and history stay. With `deleteFiles` its files go to the recycle bin and are not shared any more. */
export function libraryRemove(seriesId: number, deleteFiles: boolean): Promise<null> {
	return invoke<null>("library_remove", { seriesId, deleteFiles });
}

/** The local series for an AniList one, made when there is none. It does not join the library. */
export function seriesOpen(mode: Mode, seriesRef: SeriesRef): Promise<{ id: number }> {
	return invoke<{ id: number }>("series_open", { mode, seriesRef });
}

export function seriesDetailOptions(mode: Mode, id: number) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "series", id] as const,
		queryFn: () => invoke<SeriesDetail>("series_get", { id }),
		retry: false,
	});
}

/** `completed: false` with `fraction: 0` marks it unwatched. */
export function progressSet(unitId: number, step: { fraction: number; completed?: boolean; positionS?: number; page?: number }): Promise<Progress> {
	return invoke<Progress>("progress_set", { unitId, ...step });
}

/** Several of one series, all of them or none. History has them in the order given. */
export function progressSetMany(steps: ReadonlyArray<{ unitId: number; fraction: number; completed?: boolean }>): Promise<null> {
	return invoke<null>("progress_set_many", { steps });
}

/** F163: this one and every earlier one of its kind. */
export function unitsMarkUpto(unitId: number): Promise<{ changed: number }> {
	return invoke<{ changed: number }>("units_mark_upto", { unitId });
}

/** D-79: the first `done` it is counted in are watched or read, and the later ones are not. */
export function unitsSetDone(seriesId: number, done: number): Promise<{ changed: number }> {
	return invoke<{ changed: number }>("units_set_done", { seriesId, done });
}

/** D-78. The file is shared from the library until the user stops it. */
export function shareCreate(fileId: number): Promise<ShareLink> {
	return invoke<ShareLink>("share_create", { fileId });
}

/** D-87. One link for these files of a series. It can take minutes: `enten:share-progress` says how far it is. */
export function shareCreateMany(seriesId: number, fileIds: ReadonlyArray<number>): Promise<ShareLink> {
	return invoke<ShareLink>("share_create_many", { seriesId, fileIds });
}

/** Then `shareCreateMany` fails with `cancelled`. */
export function shareCancel(seriesId: number): Promise<null> {
	return invoke<null>("share_cancel", { seriesId });
}

/** F67: the order of Plan to Watch / Read. What is left out goes last. */
export function planReorder(mode: Mode, seriesIds: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("plan_reorder", { mode, seriesIds });
}

/** The priority star of a planned series. */
export function planStar(seriesId: number, starred: boolean): Promise<null> {
	return invoke<null>("plan_star", { seriesId, starred });
}

/** The hearted series in their new order. One it leaves out goes last. */
export function favoritesReorder(mode: Mode, seriesIds: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("favorites_reorder", { mode, kind: "series", refs: seriesIds });
}

export function favoriteSet(mode: Mode, seriesId: number, on: boolean): Promise<null> {
	return invoke<null>("favorite_set", { mode, kind: "series", ref: seriesId, on });
}
