import {
	TagIcon,
	MoonIcon,
	RssIcon,
	StackIcon,
	HeartIcon,
	FlagIcon,
	FunnelIcon,
	PlayIcon,
	HouseIcon,
	TrendUpIcon,
	SparkleIcon,
	BellIcon,
	HardDriveIcon,
	ListNumbersIcon,
	PlusCircleIcon,
	CalendarDotsIcon,
	CalendarCheckIcon,
	FlagCheckeredIcon,
	DownloadSimpleIcon,
	ListChecksIcon,
	type Icon,
} from "@phosphor-icons/react";

import { isWide } from "./looks.ts";

import type { HomeBlock, HomeBlockConfig, HomeBlockType, HomeCard, HomeLayout } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

export type SectionGroup = "library" | "smart" | "following" | "sources" | "trackers";

export type SectionKind = {
	type: HomeBlockType;
	group: SectionGroup;
	icon: Icon;
	/** Kanji beside the title, and the watermark of its ready-made card. */
	mark: string;
	layout: HomeLayout;
	limit: number;
	/** Has a choice of its own (a genre, a source…), so several on one Home make sense. */
	many?: boolean;
	/** Its name or sentence differs between anime and manga (`home.block.<type>.<mode>`). */
	perMode?: boolean;
};

/**
 * Every section a Home can hold, in the order *Add a section* lists them. The defaults repeat `HomeBlockType::default_layout` / `default_limit` in Rust.
 *
 * To add one: a line here, `home.block.*` and `home.say.*` in both locales, and its rule in `src-tauri/src/home/`.
 */
export const SECTIONS: ReadonlyArray<SectionKind> = [
	{ type: "hero", group: "library", icon: HouseIcon, mark: "表紙", layout: "hero", limit: 4 },
	{ type: "continue", group: "library", icon: PlayIcon, mark: "続き", layout: "carousel", limit: 3, perMode: true },
	{ type: "recently_downloaded", group: "library", icon: DownloadSimpleIcon, mark: "到着", layout: "grid", limit: 6 },
	{ type: "airing_today", group: "library", icon: CalendarDotsIcon, mark: "本日", layout: "timeline", limit: 8, perMode: true },
	{ type: "plan_list", group: "library", icon: ListNumbersIcon, mark: "予定", layout: "grid", limit: 6, perMode: true },
	{ type: "recently_added", group: "library", icon: PlusCircleIcon, mark: "新入", layout: "grid", limit: 6 },
	{ type: "ready_offline", group: "library", icon: HardDriveIcon, mark: "手元", layout: "grid", limit: 6 },
	{ type: "unread_volumes", group: "library", icon: StackIcon, mark: "未読", layout: "carousel", limit: 5, perMode: true },
	{ type: "almost_done", group: "smart", icon: FlagCheckeredIcon, mark: "あと少し", layout: "list", limit: 5, perMode: true },
	{ type: "by_genre", group: "smart", icon: TagIcon, mark: "分野", layout: "grid", limit: 6, many: true },
	{ type: "because_you", group: "smart", icon: HeartIcon, mark: "縁", layout: "grid", limit: 6, many: true },
	{ type: "custom_filter", group: "smart", icon: FunnelIcon, mark: "選", layout: "grid", limit: 6, many: true },
	{ type: "tonight_30", group: "smart", icon: MoonIcon, mark: "今夜", layout: "carousel", limit: 4, perMode: true },
	{ type: "finale_soon", group: "smart", icon: FlagIcon, mark: "最終", layout: "list", limit: 4, perMode: true },
	{ type: "followed_new", group: "following", icon: BellIcon, mark: "新着", layout: "grid", limit: 6 },
	{ type: "followed_week", group: "following", icon: CalendarCheckIcon, mark: "今週", layout: "grid", limit: 6 },
	{ type: "source_latest", group: "sources", icon: RssIcon, mark: "源", layout: "grid", limit: 6, many: true },
	{ type: "tracker_trending", group: "trackers", icon: TrendUpIcon, mark: "流行", layout: "grid", limit: 6 },
	{ type: "tracker_seasonal", group: "trackers", icon: SparkleIcon, mark: "季節", layout: "grid", limit: 6 },
	{ type: "tracker_list", group: "trackers", icon: ListChecksIcon, mark: "一覧", layout: "grid", limit: 6 },
];

const PLAIN: ReadonlyArray<HomeLayout> = ["carousel", "grid", "list"];

/**
 * The looks a section has beside the plain three, each where it says something: *feature* where the first one matters most, *compact* where
 * there can be many, *timeline* where every item has its time, *ranked* where the order is the point.
 */
const MORE_LAYOUTS: Partial<Record<HomeBlockType, ReadonlyArray<HomeLayout>>> = {
	continue: ["feature"],
	tonight_30: ["feature"],
	followed_new: ["feature", "timeline"],
	followed_week: ["feature", "timeline"],
	recently_added: ["feature", "compact", "timeline"],
	recently_downloaded: ["feature", "compact", "timeline"],
	source_latest: ["feature", "compact", "timeline"],
	because_you: ["feature", "ranked"],
	by_genre: ["compact"],
	custom_filter: ["compact"],
	ready_offline: ["compact"],
	unread_volumes: ["compact"],
	plan_list: ["compact", "ranked"],
	tracker_trending: ["feature", "ranked"],
	tracker_seasonal: ["feature"],
	tracker_list: ["compact"],
};

/** What a section can look like, in the order the builder offers it. */
export function layoutsFor(type: HomeBlockType): ReadonlyArray<HomeLayout> {
	if (type === "hero") return ["hero"];
	// Its list is the timeline.
	if (type === "airing_today") return ["timeline", "carousel", "grid"];
	return [...PLAIN, ...(MORE_LAYOUTS[type] ?? [])];
}

const SERIES_CARDS: ReadonlyArray<HomeCard> = ["poster", "spine", "banner", "info", "minimal"];
/** No spine, which has no room for *Get*, and no banner: words over a dithered print cannot be read. */
const RELEASE_CARDS: ReadonlyArray<HomeCard> = ["info", "poster", "minimal"];

/** It holds releases or downloads, which have a print and facts instead of a cover. */
export function holdsReleases(type: HomeBlockType): boolean {
	return type === "source_latest" || type === "recently_downloaded";
}

/** The card styles a section can take. None when its layout draws its own cards. */
export function cardsFor({ type, config: { layout } }: Pick<HomeBlock, "type" | "config">): ReadonlyArray<HomeCard> {
	if (!PLAIN.includes(layout)) return [];
	if (!holdsReleases(type)) return SERIES_CARDS;
	return layout === "list" ? ["info", "minimal"] : RELEASE_CARDS;
}

/** The card style a section shows: the one picked, where it still fits, else its own. */
export function cardOf(block: Pick<HomeBlock, "type" | "config">): HomeCard {
	const { type, config } = block;
	if (config.card && cardsFor(block).includes(config.card)) return config.card;
	if (holdsReleases(type)) return "info";
	return isWide(type) && config.layout !== "list" ? "banner" : "poster";
}

/** How many items a section may hold (docs: 3 to 12). */
export const LIMIT = { min: 3, max: 12 } as const;

/** The six the builder shows as cards, with covers. */
export const READY_MADE: ReadonlyArray<HomeBlockType> = ["tonight_30", "almost_done", "followed_week", "finale_soon", "ready_offline", "unread_volumes"];

export const GROUPS: ReadonlyArray<SectionGroup> = ["library", "smart", "following", "sources", "trackers"];

const BY_TYPE = new Map(SECTIONS.map((kind) => [kind.type, kind]));

/** Only a library fills it: no series, nothing to show. Spotlight and the finished downloads have something without one. */
export function needsLibrary(type: HomeBlockType): boolean {
	const { group } = sectionKind(type);
	return type !== "hero" && type !== "recently_downloaded" && group !== "sources" && group !== "trackers";
}

export function sectionKind(type: HomeBlockType): SectionKind {
	const kind = BY_TYPE.get(type);
	if (!kind) throw new Error(`No Home section called ${type}`);
	return kind;
}

/** Catalog key of a section's name (`block`) or its sentence (`say`). */
export function sectionKey(part: "block" | "say", type: HomeBlockType, mode: Mode): string {
	return `home.${part}.${type}${sectionKind(type).perMode ? `.${mode}` : ""}`;
}

export function newBlock(mode: Mode, type: HomeBlockType, config: Partial<HomeBlockConfig> = {}): HomeBlock {
	const { layout, limit } = sectionKind(type);
	return { id: crypto.randomUUID(), mode, type, position: 0, config: { layout, limit, ...config } };
}

export type PresetId = "default" | "binge" | "collector" | "tonight" | "offline" | "minimal";

type PresetPart = HomeBlockType | [HomeBlockType, Partial<HomeBlockConfig>];

/** Whole layouts to start from (F68). `default` is what a new Home has, the same five as `default_blocks` in Rust. */
export const PRESETS: ReadonlyArray<{ id: PresetId; parts: ReadonlyArray<PresetPart> }> = [
	{ id: "default", parts: ["hero", "continue", "followed_new", "recently_downloaded", "airing_today"] },
	{ id: "binge", parts: ["continue", "almost_done", "airing_today", "plan_list"] },
	{ id: "collector", parts: ["hero", "recently_added", "by_genre", ["custom_filter", { filter: { status: "completed", sort: "recent" } }]] },
	{ id: "tonight", parts: ["continue", "tonight_30", "finale_soon", "followed_week"] },
	{ id: "offline", parts: [["continue", { layout: "list" }], "ready_offline", "unread_volumes"] },
	{
		id: "minimal",
		parts: [
			["continue", { layout: "list" }],
			["plan_list", { layout: "list" }],
		],
	},
];

const partType = (part: PresetPart): HomeBlockType => (typeof part === "string" ? part : part[0]);

export function presetBlocks(id: PresetId, mode: Mode): Array<HomeBlock> {
	const parts = PRESETS.find((preset) => preset.id === id)?.parts ?? [];
	return parts.map((part) => (typeof part === "string" ? newBlock(mode, part) : newBlock(mode, ...part)));
}

/** The preset a board still matches, section by section. Changes inside a section do not count. */
export function matchingPreset(blocks: ReadonlyArray<HomeBlock>): PresetId | null {
	const shape = blocks.map((block) => block.type).join(" ");
	return PRESETS.find((preset) => preset.parts.map(partType).join(" ") === shape)?.id ?? null;
}
