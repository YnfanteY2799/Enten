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

import type { SidebarItemDef } from "./types.ts";

/**
 * Enten's sidebar items in RC-12 order: main, the unlabeled `more` group, then Connections.
 * ponytail: most routes past Sources do not exist yet; the router falls through until each screen lands.
 */
export function defaultNav(opts?: { downloadCount?: number; syncConflicts?: number; sourceFailing?: boolean }): Array<SidebarItemDef> {
	const downloads = opts?.downloadCount ?? 0;
	const conflicts = opts?.syncConflicts ?? 0;
	const failing = opts?.sourceFailing ?? false;
	return [
		{ id: "home", label: "Home", icon: HouseIcon, group: "main", description: "Pick up where you left off and see what's new from Following." },
		{ id: "search", label: "Search", icon: MagnifyingGlassIcon, group: "main", flyout: "search" },
		{ id: "library", label: "Library", icon: BooksIcon, group: "main", flyout: "library" },
		{
			id: "downloads",
			label: "Downloads",
			icon: DownloadSimpleIcon,
			group: "main",
			flyout: "downloads",
			badge: downloads ? <NavBadge n={downloads} /> : undefined,
		},
		{ id: "following", label: "Following", icon: BellSimpleIcon, group: "main", flyout: "following" },
		{ id: "calendar", label: "Calendar", icon: CalendarDotsIcon, group: "more", description: "This season's airing schedule and your countdowns." },
		{ id: "history", label: "History", icon: ClockCounterClockwiseIcon, group: "more", description: "What you watched and read, newest first." },
		{ id: "stats", label: "Stats", icon: ChartBarIcon, group: "more", description: "Your year in anime and manga." },
		{ id: "foryou", label: "For you", icon: SparkleIcon, group: "more", description: "Local picks, each with the reason it was picked." },
		{ id: "music", label: "Music", icon: MusicNotesIcon, group: "more", description: "Openings, endings and your playlists." },
		{
			id: "sources",
			label: "Sources",
			hint: "源",
			icon: PlugsConnectedIcon,
			group: "connections",
			flyout: "sources",
			badge: failing ? <NavBadge n={1} tone="dot" /> : undefined,
		},
		{
			id: "sync",
			label: "Sync",
			hint: "同期",
			icon: ArrowsClockwiseIcon,
			group: "connections",
			flyout: "sync",
			badge: conflicts ? <NavBadge n={conflicts} tone="warn" /> : undefined,
		},
		{ id: "import", label: "Import", hint: "移入", icon: TrayArrowDownIcon, group: "connections", description: "Bring in a Mihon backup or a tracker list." },
		{ id: "devices", label: "Devices", hint: "端末", icon: DeviceMobileIcon, group: "connections", description: "Your phone remote and remote engines." },
	];
}
