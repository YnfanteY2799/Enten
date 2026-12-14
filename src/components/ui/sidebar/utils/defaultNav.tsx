import {
	BooksIcon,
	HouseIcon,
	SparkleIcon,
	ChartBarIcon,
	BellSimpleIcon,
	MusicNotesIcon,
	TrayArrowDownIcon,
	CalendarDotsIcon,
	DeviceMobileIcon,
	DownloadSimpleIcon,
	PlugsConnectedIcon,
	ArrowsClockwiseIcon,
	MagnifyingGlassIcon,
	ClockCounterClockwiseIcon,
} from "@phosphor-icons/react";
import NavBadge from "../parts/NavBadge.tsx";
import { FLYOUT_SLOTS } from "./flyoutSlots.ts";

import type { SidebarItemDef } from "./utils.ts";

/**
 * Enten's sidebar items in RC-12 order: main, the unlabeled `more` group, then Connections.
 * ponytail: most routes past Sources do not exist yet; the router falls through until each screen lands.
 */
export function defaultNav(opts?: { downloadCount?: number; syncConflicts?: number; sourceFailing?: boolean }): Array<SidebarItemDef> {
	const downloads = opts?.downloadCount ?? 0;
	const conflicts = opts?.syncConflicts ?? 0;
	const failing = opts?.sourceFailing ?? false;
	return [
		{ id: "home", kanji: "家", label: "Home", icon: HouseIcon, group: "main", description: "Pick up where you left off and see what's new from Following." },
		{ id: "search", kanji: "探す", label: "Search", icon: MagnifyingGlassIcon, group: "main", flyout: FLYOUT_SLOTS.search },
		{ id: "library", kanji: "書庫", label: "Library", icon: BooksIcon, group: "main", flyout: FLYOUT_SLOTS.library },
		{
			id: "downloads",
			kanji: "転送",
			label: "Downloads",
			icon: DownloadSimpleIcon,
			group: "main",
			flyout: FLYOUT_SLOTS.downloads,
			badge: downloads ? <NavBadge n={downloads} /> : undefined,
		},
		{ id: "following", kanji: "追跡", label: "Following", icon: BellSimpleIcon, group: "main", flyout: FLYOUT_SLOTS.following },
		{
			id: "calendar",
			kanji: "暦",
			label: "Calendar",
			icon: CalendarDotsIcon,
			group: "more",
			description: "This season's airing schedule and your countdowns.",
		},
		{ id: "history", kanji: "履歴", label: "History", icon: ClockCounterClockwiseIcon, group: "more", description: "What you watched and read, newest first." },
		{ id: "stats", kanji: "記録", label: "Stats", icon: ChartBarIcon, group: "more", description: "Your year in anime and manga." },
		{ id: "foryou", kanji: "推薦", label: "For you", icon: SparkleIcon, group: "more", description: "Local picks, each with the reason it was picked." },
		{ id: "music", kanji: "音楽", label: "Music", icon: MusicNotesIcon, group: "more", description: "Openings, endings and your playlists." },
		{
			id: "sources",
			label: "Sources",
			hint: "源",
			icon: PlugsConnectedIcon,
			group: "connections",
			flyout: FLYOUT_SLOTS.sources,
			badge: failing ? <NavBadge n={1} tone="dot" /> : undefined,
		},
		{
			id: "sync",
			label: "Sync",
			hint: "同期",
			icon: ArrowsClockwiseIcon,
			group: "connections",
			flyout: FLYOUT_SLOTS.sync,
			badge: conflicts ? <NavBadge n={conflicts} tone="warn" /> : undefined,
		},
		{ id: "import", label: "Import", hint: "移入", icon: TrayArrowDownIcon, group: "connections", description: "Bring in a Mihon backup or a tracker list." },
		{ id: "devices", label: "Devices", hint: "端末", icon: DeviceMobileIcon, group: "connections", description: "Your phone remote and remote engines." },
	];
}
