import MainAppProvider from "@/components/providers/MainAppProvider/index.tsx";
import { FLYOUT_SLOTS } from "@/components/ui/sidebar/utils/flyoutSlots.ts";
import NavBadge from "@/components/ui/sidebar/parts/NavBadge.tsx";
import { redirect } from "react-router";
import { lazy } from "react";
import {
	BooksIcon,
	HouseIcon,
	SparkleIcon,
	ChartBarIcon,
	BellSimpleIcon,
	MusicNotesIcon,
	CalendarDotsIcon,
	DeviceMobileIcon,
	TrayArrowDownIcon,
	DownloadSimpleIcon,
	PlugsConnectedIcon,
	ArrowsClockwiseIcon,
	MagnifyingGlassIcon,
	ClockCounterClockwiseIcon,
} from "@phosphor-icons/react";

import type { NavItemDef } from "@/types/nav.ts";
import type { LoaderFunctionArgs, RouteObject } from "react-router";

/* Imports Pages */

const StadisticsPage = lazy(() => import("./Stadistics/index.tsx"));
const DownloadsPage = lazy(() => import("./Downloads/index.tsx"));
const FollowingPage = lazy(() => import("./Following/index.tsx"));
const SettingsPage = lazy(() => import("./Settings/index.tsx"));
const CalendarPage = lazy(() => import("./Calendar/index.tsx"));
const SourcesPage = lazy(() => import("./Sources/index.tsx"));
const LibraryPage = lazy(() => import("./Library/index.tsx"));
const HistoryPage = lazy(() => import("./History/index.tsx"));
const HomeSectionsPage = lazy(() => import("./Home/Sections.tsx"));
const HomeRoute = lazy(() => import("./Home/HomeRoute.tsx"));
const SplashPage = lazy(() => import("./Splash/index.tsx"));
const SearchPage = lazy(() => import("./Search/index.tsx"));
const SetupPage = lazy(() => import("./Setup/index.tsx"));

/* Imports Pages */

/**
 * The app's navigation, in sidebar order: main, the unlabeled `more` group, then Connections.
 * The sidebar and ⌘K both read this list. An item's `id` is its route (`pathForId`).
 * `flyout` picks the rail card body (`FLYOUT_SLOTS` or your own slot); `badge` may be a function of the live sidebar data.
 * ponytail: most routes past Sources do not exist yet; the router falls through until each screen lands.
 */
const APP_NAV: ReadonlyArray<NavItemDef> = [
	{ id: "home", kanji: "家", label: "Home", icon: HouseIcon, group: "main", description: "Pick up where you left off and see what's new from Following." },
	{ id: "search", kanji: "探す", label: "Search", icon: MagnifyingGlassIcon, group: "main", flyout: FLYOUT_SLOTS.search },
	{
		id: "library",
		kanji: "書庫",
		group: "main",
		icon: BooksIcon,
		label: "Library",
		flyout: FLYOUT_SLOTS.library,
		children: [{ id: "library-collections", to: "/Library/Collections", label: "Collections", icon: MagnifyingGlassIcon }],
	},
	{
		kanji: "転送",
		group: "main",
		id: "downloads",
		label: "Downloads",
		icon: DownloadSimpleIcon,
		flyout: FLYOUT_SLOTS.downloads,
		badge: (data) => (data.transfers.length > 0 ? <NavBadge n={data.transfers.length} /> : undefined),
	},
	{ id: "following", kanji: "追跡", label: "Following", icon: BellSimpleIcon, group: "main", flyout: FLYOUT_SLOTS.following },
	{ id: "calendar", kanji: "暦", label: "Calendar", icon: CalendarDotsIcon, group: "more", description: "This season's airing schedule and your countdowns." },
	{ id: "history", kanji: "履歴", label: "History", icon: ClockCounterClockwiseIcon, group: "more", description: "What you watched and read, newest first." },
	{ id: "stats", kanji: "記録", label: "Stats", icon: ChartBarIcon, group: "more", description: "Your year in anime and manga." },
	{ id: "foryou", kanji: "推薦", label: "For you", icon: SparkleIcon, group: "more", description: "Local picks, each with the reason it was picked." },
	{ id: "music", kanji: "音楽", label: "Music", icon: MusicNotesIcon, group: "more", description: "Openings, endings and your playlists." },
	{
		hint: "源",
		id: "sources",
		label: "Sources",
		group: "connections",
		icon: PlugsConnectedIcon,
		flyout: FLYOUT_SLOTS.sources,
		badge: (data) => (data.sources.some((source) => source.health === "failing") ? <NavBadge n={1} tone="dot" /> : undefined),
	},
	{
		id: "sync",
		hint: "同期",
		label: "Sync",
		group: "connections",
		flyout: FLYOUT_SLOTS.sync,
		icon: ArrowsClockwiseIcon,
		badge: (data) => (data.sync.conflicts > 0 ? <NavBadge n={data.sync.conflicts} tone="warn" /> : undefined),
	},
	{ id: "import", label: "Import", hint: "移入", icon: TrayArrowDownIcon, group: "connections", description: "Bring in a Mihon backup or a tracker list." },
	{ id: "devices", label: "Devices", hint: "端末", icon: DeviceMobileIcon, group: "connections", description: "Your phone remote and remote engines." },
];

/** `/Home` and `/Discover`, Home's names in the docs and in old links, lead to `/` with their query kept (`/Home?edit=1`). */
function toHome({ request }: LoaderFunctionArgs): Response {
	return redirect(`/${new URL(request.url).search}`);
}

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	{ path: "/Setup", element: <SetupPage /> },
	{ path: "/Splash", element: <SplashPage /> },
	{
		element: <MainAppProvider nav={APP_NAV} />,
		children: [
			{ path: "/", element: <HomeRoute /> },
			{ path: "/Home", loader: toHome },
			{ path: "/Discover", loader: toHome },
			{ path: "/Home/Sections", element: <HomeSectionsPage /> },
			{ path: "/Search", element: <SearchPage /> },
			{ path: "/Sources", element: <SourcesPage /> },
			{ path: "/Library", element: <LibraryPage /> },
			{ path: "/History", element: <HistoryPage /> },
			{ path: "/Stats", element: <StadisticsPage /> },
			{ path: "/Settings", element: <SettingsPage /> },
			{ path: "/Calendar", element: <CalendarPage /> },
			{ path: "/Following", element: <FollowingPage /> },
			{ path: "/Downloads", element: <DownloadsPage /> },
		],
	},
];
