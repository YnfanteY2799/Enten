import NavBadge from "../parts/NavBadge.tsx";
import {
	BooksIcon,
	HouseIcon,
	BellSimpleIcon,
	DownloadSimpleIcon,
	PlugsConnectedIcon,
	ArrowsClockwiseIcon,
	MagnifyingGlassIcon,
} from "@phosphor-icons/react";

import type { SidebarItemDef } from "./types.ts";

/** Enten's default sidebar items, matching the planned app routes. */
export function defaultNav(opts?: { downloadCount?: number; syncConflicts?: number; sourceFailing?: boolean }): Array<SidebarItemDef> {
	const downloads = opts?.downloadCount ?? 0;
	const conflicts = opts?.syncConflicts ?? 0;
	const failing = opts?.sourceFailing ?? false;
	return [
		{ id: "home", label: "Home", icon: HouseIcon, group: "main", shortcut: "G H", flyout: "tooltip" },
		{ id: "search", label: "Search", icon: MagnifyingGlassIcon, group: "main", shortcut: "G S", flyout: "tooltip" },
		{ id: "library", label: "Library", icon: BooksIcon, group: "main", shortcut: "G L", flyout: "library" },
		{
			id: "downloads",
			label: "Downloads",
			icon: DownloadSimpleIcon,
			group: "main",
			shortcut: "G D",
			flyout: "downloads",
			badge: downloads ? <NavBadge n={downloads} /> : undefined,
		},
		{ id: "following", label: "Following", icon: BellSimpleIcon, group: "main", shortcut: "G F", flyout: "following" },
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
	];
}
