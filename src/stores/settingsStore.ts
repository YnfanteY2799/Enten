import { fetchSettings, saveSettingsPatch } from "@/utils/uiPrefs.ts";
import { useCallback, useEffect } from "react";
import { create } from "zustand";

import type { WhenDoneAction } from "@/api/Desktop/index.ts";
import type { SafetyPrefs } from "@/api/Settings/index.ts";
import type { Anime4kPreset, Dialogue, PlayerKind, SubtitleStyle } from "@/api/Player/index.ts";
import type { MainTracker } from "@/utils/consts/trackers.ts";
import type { Mode } from "@/types/common.ts";

/** Only the keys the Settings panes edit; the backend owns the rest of each object. */
export type SeedAction = "pause" | "remove";
export type StalledAction = "offer" | "auto" | "off";
export type PowerAction = "none" | "throttle" | "pause";
export type ProxyKind = "none" | "socks5" | "http";

/** The order waiting downloads start in (F82). `manual` is the user's own order, shown as "Mine". */
export type QueueOrder = "manual" | "newest" | "smallest";
/** Which link Search's Get starts from. The other one is the fallback. */
export type GetFrom = "torrentFile" | "magnet";

export type DownloadsPrefs = {
	seedRatio: number;
	seedHours: number;
	killSwitch: boolean;
	seedPrivate: boolean;
	shareWhenDone: boolean;
	seedAction: SeedAction;
	guardAutoResume: boolean;
	guardBlockStart: boolean;
	bindInterface: string | null;
	/** Kibibytes per second. `null` or `0` is no limit. */
	limitDownKbps: number | null;
	limitUpKbps: number | null;
	maxActive: number;
	stalledAfterMin: number;
	stalledAction: StalledAction;
	/** Split the Downloads list by series (F166). */
	groupBySeries: boolean;
	/** Boost what's next (F166): the earliest episode or chapter of each series goes first. */
	autoPriorityNext: boolean;
	/** Per mode. A move by hand switches that mode back to `manual` (the backend does it with the move). */
	queueOrder: { anime: QueueOrder; manga: QueueOrder };
	/** Incoming port. `null` lets the system pick a free one each time the session opens. */
	port: number | null;
	upnp: boolean;
	/** DHT and local peer discovery (F82). */
	dht: boolean;
	/** Peers per torrent, 10–500. */
	maxPeers: number;
	/** The detail sheet offers a speed limit for one download (F82). */
	perTransferLimits: boolean;
	/** Search's Get: the `.torrent` file (trackers and file list inside, starts at once) or the magnet (waits for peers). */
	getFrom: GetFrom;
	/** What a rule finds is downloaded. Off: it waits for the user. */
	autoGrab: boolean;
};

/** Files that come straight from a host (F64). */
export type DirectPrefs = { maxParallel: number; perHost: number };

export type StoragePrefs = {
	reserveGb: number;
	preflight: boolean;
	alertBelowGb: number;
	pauseWhenLow: boolean;
	/** Cleaning up never picks the files of a favorite by itself (D-67). */
	favourites: boolean;
	/** How often Enten makes a backup by itself. */
	backupEvery: "off" | "day" | "week" | "month";
	/** Where those go. `null`: Enten's own folder. */
	backupFolder: string | null;
	/** How many of them stay, 1–50. */
	backupKeep: number;
};

export type PowerPrefs = { onBattery: PowerAction; onMetered: PowerAction; throttlePct: number; resumeOnPower: boolean };

export type ProxyPrefs = {
	host: string;
	port: number;
	peers: boolean;
	kind: ProxyKind;
	sources: boolean;
	trackers: boolean;
	remoteDns: boolean;
	failClosed: boolean;
	username: string | null;
};

export type BlocklistsPrefs = { enabled: boolean };

export type DesktopPrefs = {
	tray: boolean;
	closeToTray: boolean;
	trayFirstClose: boolean;
	autostart: boolean;
	autostartTray: boolean;
	whenDone: WhenDoneAction;
	whenDoneOnce: boolean;
	shortcuts: { enabled: boolean; show: string; pauseAll: string };
};

/** F20: the percent of an episode after which it counts as watched, 50–100. */
export type PlayerPrefs = {
	watchedAt: number;
	/** Episodes play in Enten itself (F37). */
	builtin: boolean;
	volume: number;
	/** `sdr`: HDR is always converted. */
	hdr: "auto" | "sdr";
	/** Empty: the usual one. */
	audioDevice: string;
	/** Surround sound goes to a receiver as it is. */
	audioUntouched: boolean;
	openWith: boolean;
	/** F147: how far the volume goes, in percent. */
	volumeBoostMax: "100" | "150" | "200";
	/** F147: voices stand out from music and effects. */
	dialogue: Dialogue;
	/** F123: while Space or the picture is held. */
	holdSpeed: number;
	/** F165: a video goes on in the corner when its page is left. */
	miniPlayer: boolean;
	/** F120: a download plays before all of it is here. */
	streamWhileDownloading: boolean;
	/** F120: `strict` also waits for the antivirus before the first picture. */
	streamSafety: "strict" | "balanced";
};

/** F43. `stillWatchingAfter`: episodes in a row that nobody touched, 0 for never. */
export type AutoPlayPrefs = { enabled: boolean; countdownSec: number; stillWatchingAfter: number };

/** F45. The shape of a GIF is a slice of its own. */
export type CapturePrefs = {
	/** Empty: *Enten* in the user's pictures. */
	folder: string;
	stillFormat: "png" | "jpg" | "webp";
	/** `window`: as large as it is on the screen. Clips and GIFs only ask whether the subtitles are on it. */
	stillSource: "video" | "subtitles" | "window";
	copyToClipboard: boolean;
	clipFormat: "mp4" | "webm";
};

export type GifPrefs = { format: "gif" | "webp"; maxSeconds: number; width: number; fps: number };

export type SkipPrefs = {
	mode: "off" | "button" | "auto";
	types: Array<string>;
	/** Finds them by the sound two episodes share. */
	detect: boolean;
	/** Asks AniSkip, which then learns what is watched. */
	aniskip: boolean;
};

export type TrackPrefs = SubtitleStyle & {
	/** The languages of the first episode of a series; after that it goes by what was picked. */
	preferAudio: Array<string>;
	preferSubs: Array<string>;
	/** With all the dialogue, not only signs and songs. */
	preferFull: boolean;
	/** One press of Z or X. */
	stepMs: number;
};

export type Anime4kPrefs = { preset: Anime4kPreset; offOnBattery: boolean; offOnDrops: boolean; toggleKey: boolean };

/** F124. `path` is empty while Enten finds the program itself. `args` is only for a program of the user's own. */
export type ExternalPlayerPrefs = {
	kind: "none" | PlayerKind;
	/** The program of `kind`. Empty: the one in `paths`, or the one Enten finds. */
	path: string;
	/** What a program Enten does not know is started with. */
	args: string;
	/** The program the user showed Enten for each player. */
	paths: Partial<Record<PlayerKind, string>>;
	/** What each player is started with besides what it needs, such as `--fullscreen`. */
	options: Partial<Record<PlayerKind, string>>;
};

/** How Enten's own reader shows a book (F8, F153). What is picked for one series is with the series (`ReaderLook`). */
export type ReaderPrefs = {
	/** *Read* opens it. Off: the program of `reader.external`. */
	builtin: boolean;
	/** Percent of the pages from which on a chapter is read. */
	readAt: number;
	/** For a series that nothing else says it of. */
	direction: "auto" | "rtl" | "ltr";
	spreads: "auto" | "single" | "double";
	fit: "page" | "width" | "original" | "smart";
	/** Between the pages of a webtoon. */
	gap: "none" | "small" | "large";
	/** Percent of the window. */
	stripWidth: number;
	background: "black" | "ink" | "paper" | "white" | "theme";
	/** A click at the side turns the page. */
	edges: boolean;
	/** F120. */
	readWhileDownloading: boolean;
	/** F125. How fast a webtoon moves by itself: percent of the height of the window, in a second. */
	autoScrollSpeed: number;
	/** F125. How long a page stands when they turn by themselves. */
	autoTurnSeconds: number;
	/** F153. How long the rest of a chapter takes, from how fast one reads. */
	timeEstimate: boolean;
	/** Write all of it: a slice is only joined at its first level. */
	novel: NovelPrefs;
};

/** How a light novel looks (F127). */
export type NovelPrefs = {
	/** 16, 18 or 21 points. */
	size: "s" | "m" | "l";
	/** `paper`: the colours of the app. */
	theme: "paper" | "sepia" | "night";
	flow: "scroll" | "pages";
	font: "serif" | "sans";
	/** Between the lines. */
	spacing: "close" | "normal" | "wide";
	width: "narrow" | "normal" | "wide";
};

/** The user's own program for manga, for what Enten does not read and for who prefers it. `path` is for `program`; `system`: the one this computer uses for such files. */
export type ExternalReaderPrefs = { kind: "none" | "system" | "program"; path: string };

export type MediaControlsPrefs = { enabled: boolean; showTitles: boolean };

/** When Gaming mode is on (F82). `auto`: while a game runs. */
export type GamingMode = "off" | "on" | "auto";

/** What Gaming mode does while it is on (F82): slow transfers to `gamingLimitKbps`, or pause them. */
export type GamingAction = "limit" | "pause";

/** F82 / F29 bandwidth door. Stored as an untyped Map on the Rust side. */
export type BandwidthPrefs = {
	/** The week does not count until then. */
	override: { kind: "hour" | "tomorrow"; until: number } | null;
	scheduleEnabled: boolean;
	/** 336 half hours, Monday 00:00 first: `f`ull, `s`low or `p`aused. Read it with `readWeek`. */
	week: string;
	slowDownKbps: number;
	slowUpKbps: number;
	idleAfterMin: number;
	idleOnly: boolean;
	gamingMode: GamingMode;
	gamingAction: GamingAction;
	gamingLimitKbps: number;
	/** File names that `auto` took for a game and the user said are none. */
	notGames: Array<string>;
};

/** F43: how many of the next ones are fetched before the user gets there. */
export type PrefetchPrefs = {
	enabled: boolean;
	/** 1–3. */
	animeNext: number;
	/** Chapters, 1–10. */
	mangaNext: number;
	unmeteredOnly: boolean;
};

export type FoldersPrefs = {
	anime: string;
	manga: string;
};

export type IntakePrefs = { clipboard: boolean; dropAnywhere: boolean };

/** Only the key the Downloads sheet edits; the rest of `notifications` (ntfy, inbox) stays the backend's. */
export type NotificationsPrefs = { onDownloadFinished: boolean };

export type PrivacyPrefs = { hide18: boolean; blurIncognito: boolean };

/** F84: every enabled source at once, or one after another in the user's order. */
export type SearchMode = "all" | "ordered";
/** F83: how often enabled sources get one tiny health request. */
export type CheckEvery = "15m" | "1h" | "6h" | "never";
/** F86: results in other languages sink. */
export type SourcesLang = "any" | "en" | "es" | "ja";

/** F83–F86: the Sources page gear sheet and Settings → Sources & sync (`sources-page.md` §10). */
export type SourcesPrefs = {
	searchMode: SearchMode;
	lang: SourcesLang;
	autoUpdate: boolean;
	checkEvery: CheckEvery;
	/** Seconds before a source counts as not answering, 2–30. */
	timeout: number;
	/** Default requests per second to any one source, 1–10. */
	rate: number;
};

/** RC-19 interface prefs. `undoSeconds` is how long an undo toast waits (F170). */
export type UiPrefs = { undoSeconds: 5 | 8 | 15 };

/** F112: `auto` is on for Windows and macOS, off on Linux. */
export type BlurEffects = "auto" | "on" | "off";
/** F113: 4, 8 or 14 px. */
export type BlurLevel = "small" | "medium" | "high";
/** The blur keys of `theme`; base and palette are kept by the theme provider. */
export type ThemeBlurPrefs = { blurEffects: BlurEffects; blurLevel: BlurLevel };

export type LibraryLayout = "grid" | "list" | "compact";
/** F172. */
export type LibraryCard = "poster" | "obi" | "spine" | "ticket" | "catalogue" | "upright" | "print" | "depth" | "foil" | "waterline" | "tide" | "book" | "enso";
export type LibrarySize = "small" | "medium" | "large";
/** What a card says about its series besides the title (D-79). */
export type LibraryShow = "next" | "progress" | "count" | "facts" | "genres" | "score" | "native" | "marks";
export type LibrarySort = "recent" | "added" | "aired" | "title" | "score" | "size" | "year" | "nearest" | "short" | "anilist";
/** What each plank of the shelf holds (D-80). */
export type LibraryGroup = "none" | "genre" | "decade" | "maker" | "stage";

/** A shelf of the user's own: a filter with a name (D-80). `filter` is the text of the address. */
export type LibraryShelf = { id: string; mode: Mode; name: string; filter: string; sort: LibrarySort; group: LibraryGroup };

/** The Library page (F114, F155, F167, F172, D-79, D-80). */
export type LibraryPrefs = {
	view: LibraryLayout;
	/** Per mode: manga starts as a shelf of spines. */
	cardStyle: { anime: LibraryCard; manga: LibraryCard };
	/** Per mode, for the grid. */
	cardSize: { anime: LibrarySize; manga: LibrarySize };
	cardShow: { anime: ReadonlyArray<LibraryShow>; manga: ReadonlyArray<LibraryShow> };
	/** The hero follows the card under the pointer or the focus. */
	hoverCard: boolean;
	/** The hero is only its first line. */
	heroFolded: boolean;
	/** The parts of one story share a card (D-88). */
	groupFranchises: boolean;
	sort: LibrarySort;
	group: { anime: LibraryGroup; manga: LibraryGroup };
	/** Of both modes, in the user's order. */
	shelves: ReadonlyArray<LibraryShelf>;
	unwatchedBadge: boolean;
	/** D-88: `.enten/series.json` in the folder of each series. Of both modes. */
	seriesFile: boolean;
	/** A chapter that arrives as images is filed as one CBZ. */
	packCbz: boolean;
	/** Loose chapters that a new volume has inside go to the recycle bin. */
	preferVolumes: boolean;
	/** D-93: files are looked at in the background, once each. */
	checkFiles: boolean;
	/** D-93: a picture out of each episode on the Series page. */
	stills: boolean;
	/** D-93: blurred until the episode is begun. */
	blurStills: boolean;
	/** D-93: small pictures along the bar of the player. */
	seekPreviews: boolean;
	names: LibraryNames;
};

/** How the files Enten files are called (D-88): a template for each kind. `library/naming.rs` knows the pieces. */
export type LibraryNames = { episode: string; film: string; volume: string; chapter: string };

/** Enten's own. Rust: `LibraryNames`. */
export const NAMES: LibraryNames = {
	episode: "{title}/Season {season:02}/{title} - S{season:02}E{ep:02} [{group}][{res}]",
	film: "{title}/{title} [{group}][{res}]",
	volume: "{title}/{title} v{vol:02}",
	chapter: "{title}/Chapters/{title} c{ch:03}",
};

/** How the whole Home page looks (`utils/design.ts` there). */
export type HomeDesign = "original" | "bento" | "magazine";

/** The Home page. Each mode has its own Home, so each has its own design. */
export type HomePrefs = {
	design: { anime: HomeDesign; manga: HomeDesign };
	/** F160: a picture of where an episode was left. */
	continueFrames: boolean;
	/** F161: one thing that fits the time you have, under *Continue*. */
	tonight: boolean;
};

/** The Search page. */
export type SearchPrefs = {
	/** F67: Plan to Watch / Read beside the results. */
	showPlanList: boolean;
	/** F168: past searches are kept and offered again. */
	recent: boolean;
	/** F168: what is in the library comes before the rest. */
	libraryFirst: boolean;
};

/** `filler` (F27, F76). `skip`: filler and recaps are passed over. A series can go its own way (`series_prefs.canon_only`). */
export type FillerPrefs = { skip: boolean };

/** The spoiler shield (F46), of what was not watched or read yet. A series can go its own way (`series_prefs.spoiler_shield`). */
export type SpoilerPrefs = {
	enabled: boolean;
	hideTitles: boolean;
	hideThumbnails: boolean;
	hideSynopses: boolean;
	/** The one to go on with stays to be seen. */
	revealNext: boolean;
};

/** How often the sources are asked for what the rules want, 5–120 minutes. */
export type FollowingPrefs = { checkEveryMin: number };

export type CalendarCardId = "next" | "planner" | "delays";

/** The parts of the Calendar page. */
export type CalendarSectionId = "today" | "days" | CalendarCardId;

/** `side`: in the column beside the days. */
export type CalendarArrangement = { main: Array<CalendarSectionId>; side: Array<CalendarCardId> };

/** `layouts`: where the user put the parts, by view. A view is not in it until they move one there. */
export type CalendarPrefs = { layouts: Partial<Record<"timeline" | "week" | "month" | "season", CalendarArrangement>> };

/** Who tells Enten about series. Written with `trackers_set_main`, not with a patch: the backend has to change over too. */
export type TrackersPrefs = { main: MainTracker };

/** For you (F57). `useScores`: what the user gave a series counts. */
export type RecommendationsPrefs = { enabled: boolean; useScores: boolean };

export type SliceMap = {
	home: HomePrefs;
	search: SearchPrefs;
	library: LibraryPrefs;
	ui: UiPrefs;
	spoilers: SpoilerPrefs;
	filler: FillerPrefs;
	theme: ThemeBlurPrefs;
	intake: IntakePrefs;
	safety: SafetyPrefs;
	security: PrivacyPrefs;
	power: PowerPrefs;
	storage: StoragePrefs;
	directSources: DirectPrefs;
	downloads: DownloadsPrefs;
	desktop: DesktopPrefs;
	bandwidth: BandwidthPrefs;
	prefetch: PrefetchPrefs;
	folders: FoldersPrefs;
	notifications: NotificationsPrefs;
	player: PlayerPrefs;
	"player.skip": SkipPrefs;
	"player.autoplay": AutoPlayPrefs;
	"player.capture": CapturePrefs;
	"player.capture.gif": GifPrefs;
	"player.subtitles": TrackPrefs;
	"player.anime4k": Anime4kPrefs;
	"player.external": ExternalPlayerPrefs;
	"player.mediaControls": MediaControlsPrefs;
	reader: ReaderPrefs;
	"reader.external": ExternalReaderPrefs;
	"network.proxy": ProxyPrefs;
	"network.blocklists": BlocklistsPrefs;
	sources: SourcesPrefs;
	trackers: TrackersPrefs;
	following: FollowingPrefs;
	calendar: CalendarPrefs;
	recommendations: RecommendationsPrefs;
};

export type SliceKey = keyof SliceMap;

/** Mirrors `settings.rs` defaults so the pane renders sensibly before (or without) the backend. */
const SLICE_DEFAULTS: SliceMap = {
	library: {
		view: "grid",
		cardStyle: { anime: "poster", manga: "spine" },
		cardSize: { anime: "medium", manga: "medium" },
		cardShow: { anime: ["next", "progress", "marks"], manga: ["next", "progress"] },
		hoverCard: true,
		heroFolded: false,
		groupFranchises: true,
		sort: "recent",
		group: { anime: "none", manga: "none" },
		shelves: [],
		unwatchedBadge: true,
		seriesFile: true,
		packCbz: false,
		preferVolumes: false,
		checkFiles: true,
		stills: true,
		blurStills: false,
		seekPreviews: true,
		names: NAMES,
	},
	recommendations: { enabled: true, useScores: true },
	home: { design: { anime: "original", manga: "original" }, continueFrames: true, tonight: true },
	search: { showPlanList: true, recent: true, libraryFirst: true },
	ui: { undoSeconds: 8 },
	filler: { skip: false },
	spoilers: { enabled: false, hideTitles: true, hideThumbnails: true, hideSynopses: true, revealNext: true },
	theme: { blurEffects: "auto", blurLevel: "high" },
	intake: { clipboard: false, dropAnywhere: true },
	safety: { level: "balanced", scanEnabled: true, markOfTheWeb: true, hashList: true },
	security: { hide18: true, blurIncognito: true },
	"network.proxy": { kind: "none", host: "", port: 1080, username: null, peers: true, trackers: true, sources: true, remoteDns: true, failClosed: true },
	power: { onBattery: "throttle", onMetered: "pause", throttlePct: 30, resumeOnPower: true },
	directSources: { maxParallel: 2, perHost: 1 },
	storage: { reserveGb: 15, preflight: true, alertBelowGb: 10, pauseWhenLow: true, favourites: true, backupEvery: "week", backupFolder: null, backupKeep: 5 },
	desktop: {
		tray: true,
		whenDone: "none",
		autostart: false,
		closeToTray: true,
		whenDoneOnce: true,
		autostartTray: true,
		trayFirstClose: true,
		shortcuts: { enabled: true, show: "CommandOrControl+Alt+E", pauseAll: "CommandOrControl+Alt+P" },
	},
	player: {
		watchedAt: 85,
		builtin: false,
		volume: 100,
		hdr: "auto",
		audioDevice: "",
		audioUntouched: false,
		openWith: false,
		holdSpeed: 2,
		volumeBoostMax: "150",
		dialogue: "off",
		miniPlayer: true,
		streamWhileDownloading: true,
		streamSafety: "strict",
	},
	"player.skip": { mode: "button", types: ["op", "ed", "recap"], detect: true, aniskip: false },
	"player.capture": { folder: "", stillFormat: "png", stillSource: "subtitles", copyToClipboard: true, clipFormat: "mp4" },
	"player.capture.gif": { format: "gif", maxSeconds: 8, width: 480, fps: 15 },
	"player.autoplay": { enabled: true, countdownSec: 8, stillWatchingAfter: 4 },
	"player.subtitles": {
		size: 100,
		position: 100,
		font: "",
		outline: true,
		background: false,
		forceStyle: false,
		preferAudio: ["ja"],
		preferSubs: ["en"],
		preferFull: true,
		stepMs: 100,
	},
	"player.anime4k": { preset: "off", offOnBattery: true, offOnDrops: true, toggleKey: true },
	"player.external": { kind: "none", path: "", args: "{file}", paths: {}, options: {} },
	"player.mediaControls": { enabled: true, showTitles: true },
	reader: {
		builtin: true,
		readAt: 95,
		direction: "auto",
		spreads: "auto",
		fit: "smart",
		gap: "none",
		stripWidth: 60,
		background: "black",
		edges: true,
		readWhileDownloading: true,
		autoScrollSpeed: 8,
		autoTurnSeconds: 15,
		timeEstimate: true,
		novel: { size: "m", theme: "paper", flow: "scroll", font: "sans", spacing: "normal", width: "normal" },
	},
	"reader.external": { kind: "none", path: "" },
	"network.blocklists": { enabled: true },
	bandwidth: {
		scheduleEnabled: true,
		week: "",
		slowDownKbps: 1024,
		slowUpKbps: 256,
		idleOnly: false,
		idleAfterMin: 5,
		override: null,
		gamingMode: "off",
		gamingAction: "limit",
		gamingLimitKbps: 1024,
		notGames: [],
	},
	prefetch: { enabled: false, animeNext: 1, mangaNext: 1, unmeteredOnly: true },
	folders: { anime: "", manga: "" },
	notifications: { onDownloadFinished: true },
	trackers: { main: "anilist" },
	following: { checkEveryMin: 15 },
	calendar: { layouts: {} },
	sources: { searchMode: "all", lang: "any", autoUpdate: true, checkEvery: "1h", timeout: 8, rate: 2 },
	downloads: {
		seedRatio: 1,
		seedHours: 48,
		killSwitch: false,
		seedPrivate: true,
		seedAction: "pause",
		shareWhenDone: false,
		bindInterface: null,
		guardAutoResume: true,
		guardBlockStart: true,
		limitDownKbps: null,
		limitUpKbps: null,
		maxActive: 3,
		stalledAfterMin: 30,
		stalledAction: "offer",
		groupBySeries: true,
		autoPriorityNext: true,
		queueOrder: { anime: "manual", manga: "manual" },
		port: null,
		upnp: true,
		dht: true,
		maxPeers: 80,
		perTransferLimits: true,
		getFrom: "torrentFile",
		autoGrab: true,
	},
};

function readSlice(settings: unknown, path: SliceKey): unknown {
	return path.split(".").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), settings);
}

/** `("network.proxy", p)` → `{ network: { proxy: p } }` — an RFC 7386 merge patch for `settings_set`. */
function buildPatch(path: SliceKey, next: object): Record<string, unknown> {
	return path.split(".").reduceRight<Record<string, unknown>>((inner, key) => ({ [key]: inner }), next as Record<string, unknown>);
}

type SettingsState = { values: SliceMap; ready: boolean };

type SliceWrite = { path: SliceKey; next: object };

/** One copy of every slice, so a control that patches a slice updates everything else that shows it. */
const useSettingsStore = create<SettingsState>(() => ({ values: SLICE_DEFAULTS, ready: false }));

/** Writes the backend has not answered yet. */
const unsaved = new Set<SliceWrite>();

/** Writes the running load may not have seen; they win over what it returns. `null` while nothing is loading. */
let overlay: Array<SliceWrite> | null = null;

function withWrite(values: SliceMap, { path, next }: SliceWrite): SliceMap {
	return { ...values, [path]: { ...values[path], ...next } };
}

/** Re-read settings from the backend. Calls made while a load is running share it. */
async function loadSettings(): Promise<void> {
	if (overlay !== null) return;
	overlay = [...unsaved];
	const settings = await fetchSettings();
	const writes = overlay;
	overlay = null;
	// No backend (browser preview) or a failed read: keep what we have.
	if (!settings) {
		useSettingsStore.setState({ ready: true });
		return;
	}
	let values = SLICE_DEFAULTS;
	for (const path of Object.keys(SLICE_DEFAULTS) as Array<SliceKey>) {
		const raw = readSlice(settings, path);
		if (raw && typeof raw === "object") values = withWrite(values, { path, next: raw });
	}
	useSettingsStore.setState({ values: writes.reduce(withWrite, values), ready: true });
}

/**
 * Re-reads settings the backend changed on its own, such as the queue order a move by hand switches to Mine.
 *
 * @example
 * ```ts
 * await torrentReorder(ids);
 * void refreshSettings();
 * ```
 */
export function refreshSettings(): Promise<void> {
	return loadSettings();
}

/**
 * A slice as the app has it now, outside React (defaults until the first load).
 *
 * @example
 * ```ts
 * const seconds = currentSlice("ui").undoSeconds;
 * ```
 */
export function currentSlice<K extends SliceKey>(path: K): SliceMap[K] {
	return useSettingsStore.getState().values[path];
}

/**
 * Patches a slice outside React, such as an Undo that runs after the control that made the change is gone.
 *
 * @example
 * ```ts
 * saveSlice("downloads", { limitDownKbps: null });
 * ```
 */
export function saveSlice<K extends SliceKey>(path: K, next: Partial<SliceMap[K]>): void {
	void patchSlice(path, next);
}

/** The same, for work that needs the backend to know: it settles once the file is written. */
export function saveSliceNow<K extends SliceKey>(path: K, next: Partial<SliceMap[K]>): Promise<void> {
	return patchSlice(path, next);
}

/** What a command of its own has written already, such as `trackers_set_main`. */
export function adoptSlice<K extends SliceKey>(path: K, next: Partial<SliceMap[K]>): void {
	const write: SliceWrite = { path, next };
	useSettingsStore.setState((state) => ({ values: withWrite(state.values, write) }));
	overlay?.push(write);
}

async function patchSlice(path: SliceKey, next: object): Promise<void> {
	const write: SliceWrite = { path, next };
	useSettingsStore.setState((state) => ({ values: withWrite(state.values, write) }));
	unsaved.add(write);
	overlay?.push(write);
	await saveSettingsPatch(buildPatch(path, next));
	unsaved.delete(write);
}

/**
 * One slice of `settings.json`, shared by every component that reads it: patches show everywhere at once and only the changed keys are synced.
 * Each mount re-reads the file, because the tray, Setup, and the theme write to it too.
 *
 * Trap: the patch is a merge patch, so pass only what changed. Sending `null` removes the key (back to its default).
 */
export function useSettingsSlice<K extends SliceKey>(path: K): { value: SliceMap[K]; ready: boolean; patch: (next: Partial<SliceMap[K]>) => void } {
	// Hooks
	const value = useSettingsStore((state) => state.values[path]);
	const ready = useSettingsStore((state) => state.ready);

	// Memoized Functions
	const patch = useCallback((next: Partial<SliceMap[K]>): void => void patchSlice(path, next), [path]);

	// Effects
	useEffect(() => {
		void loadSettings();
	}, []);

	return { value, ready, patch };
}
