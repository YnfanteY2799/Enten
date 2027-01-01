import MainAppProvider from "@/components/providers/MainAppProvider/index.tsx";
import { FLYOUT_SLOTS } from "@/components/ui/sidebar/utils/flyoutSlots.ts";
import NavBadge from "@/components/ui/sidebar/parts/NavBadge.tsx";
import PageError from "@/components/session/parts/PageError.tsx";
import { lazyPage, pageHandle } from "@/utils/functions/pageCode.ts";
import { redirect } from "react-router";
import {
	BooksIcon,
	HeartIcon,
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
	UsersThreeIcon,
	StackIcon,
	FlameIcon,
	CompassIcon,
	FlagCheckeredIcon,
} from "@phosphor-icons/react";

import type { NavItemDef } from "@/types/nav.ts";
import type { LoaderFunctionArgs, RouteObject } from "react-router";

/* Imports Pages */

const StadisticsPage = lazyPage(() => import("./Stadistics/index.tsx"));
const SeriesPage = lazyPage(() => import("./Series/index.tsx"));
const ProfilePage = lazyPage(() => import("./People/Profile.tsx"));
const DownloadsPage = lazyPage(() => import("./Downloads/index.tsx"));
const FollowingPage = lazyPage(() => import("./Following/index.tsx"));
const SettingsPage = lazyPage(() => import("./Settings/index.tsx"));
const CalendarPage = lazyPage(() => import("./Calendar/index.tsx"));
const SourcesPage = lazyPage(() => import("./Sources/index.tsx"));
const ForYouPage = lazyPage(() => import("./ForYou/index.tsx"));
const LibraryPage = lazyPage(() => import("./Library/index.tsx"));
const UnsortedPage = lazyPage(() => import("./Library/Unsorted.tsx"));
const HistoryPage = lazyPage(() => import("./History/index.tsx"));
const HomeSectionsPage = lazyPage(() => import("./Home/Sections.tsx"));
const PlannerPage = lazyPage(() => import("./Calendar/Planner.tsx"));
const ChartPage = lazyPage(() => import("./Calendar/Chart.tsx"));
const RecapPage = lazyPage(() => import("./Calendar/Recap.tsx"));
const HomeRoute = lazyPage(() => import("./Home/HomeRoute.tsx"));
const SplashPage = lazyPage(() => import("./Splash/index.tsx"));
const PeoplePage = lazyPage(() => import("./People/index.tsx"));
const SearchPage = lazyPage(() => import("./Search/index.tsx"));
const SetupPage = lazyPage(() => import("./Setup/index.tsx"));
const ReadPage = lazyPage(() => import("./Read/index.tsx"));
const WatchPage = lazyPage(() => import("./Watch/index.tsx"));
const SoonPage = lazyPage(() => import("./Soon/index.tsx"));

/* Imports Pages */

/**
 * The app's navigation, in sidebar order: main, the unlabeled `more` group, then Connections.
 * The sidebar and ⌘K both read this list. An item's `id` is its route (`pathForId`).
 * `flyout` picks the rail card body (`FLYOUT_SLOTS` or your own slot); `badge` may be a function of the live sidebar data.
 * ponytail: some of these have no page yet; `SoonPage` stands in until each screen lands.
 */
const APP_NAV: ReadonlyArray<NavItemDef> = [
	{ id: "home", kanji: "家", labelKey: "nav.home", icon: HouseIcon, group: "main", descriptionKey: "nav.home.about" },
	{ id: "search", kanji: "探す", labelKey: "nav.search", icon: MagnifyingGlassIcon, group: "main", flyout: FLYOUT_SLOTS.search },
	{
		id: "library",
		kanji: "書庫",
		group: "main",
		icon: BooksIcon,
		labelKey: "nav.library",
		flyout: FLYOUT_SLOTS.library,
		children: [
			{ id: "library-all", to: "/Library", default: true, labelKey: "nav.library.all", icon: BooksIcon },
			{ id: "library-favorites", to: "/Library?tab=favorites", labelKey: "nav.library.favorites", icon: HeartIcon },
			{ id: "library-people", to: "/People", labelKey: "nav.library.people", icon: UsersThreeIcon },
			{
				id: "library-unsorted",
				to: "/Library/Unsorted",
				labelKey: "nav.library.unsorted",
				icon: StackIcon,
				badge: (data) => (data.unsorted > 0 ? <NavBadge inline n={data.unsorted} /> : undefined),
			},
		],
	},
	{
		kanji: "転送",
		group: "main",
		id: "downloads",
		labelKey: "nav.downloads",
		icon: DownloadSimpleIcon,
		flyout: FLYOUT_SLOTS.downloads,
		badge: (data) => (data.transfers.length > 0 ? <NavBadge n={data.transfers.length} /> : undefined),
	},
	{
		kanji: "追跡",
		group: "main",
		id: "following",
		icon: BellSimpleIcon,
		labelKey: "nav.following",
		flyout: FLYOUT_SLOTS.following,
		badge: (data) => {
			const fresh = data.following.filter((one) => one.isNew).length;
			return fresh > 0 ? <NavBadge n={fresh} /> : undefined;
		},
	},
	{
		id: "calendar",
		kanji: "暦",
		group: "more",
		icon: CalendarDotsIcon,
		labelKey: "nav.calendar",
		descriptionKey: "nav.calendar.about",
		children: [
			{ id: "calendar-schedule", to: "/Calendar", default: true, labelKey: "nav.calendar.schedule", icon: CalendarDotsIcon },
			{ id: "calendar-planner", to: "/Calendar/Planner", only: "anime", labelKey: "nav.calendar.planner", icon: CompassIcon },
			{ id: "calendar-chart", to: "/Calendar/Chart", labelKey: "nav.calendar.chart", icon: FlameIcon },
			{ id: "calendar-recap", to: "/Calendar/Recap", only: "anime", labelKey: "nav.calendar.recap", icon: FlagCheckeredIcon },
		],
	},
	{ id: "history", kanji: "履歴", labelKey: "nav.history", icon: ClockCounterClockwiseIcon, group: "more", descriptionKey: "nav.history.about" },
	{ id: "stats", kanji: "記録", labelKey: "nav.stats", icon: ChartBarIcon, group: "more", descriptionKey: "nav.stats.about" },
	{ id: "foryou", kanji: "推薦", labelKey: "nav.foryou", icon: SparkleIcon, group: "more", descriptionKey: "nav.foryou.about" },
	{ id: "music", kanji: "音楽", labelKey: "nav.music", icon: MusicNotesIcon, group: "more", descriptionKey: "nav.music.about" },
	{
		hint: "源",
		id: "sources",
		labelKey: "nav.sources",
		group: "connections",
		icon: PlugsConnectedIcon,
		flyout: FLYOUT_SLOTS.sources,
		badge: (data) => (data.sources.some((source) => !source.resting && source.health === "failing") ? <NavBadge n={1} tone="dot" /> : undefined),
	},
	{
		id: "sync",
		hint: "同期",
		labelKey: "nav.sync",
		group: "connections",
		flyout: FLYOUT_SLOTS.sync,
		icon: ArrowsClockwiseIcon,
		badge: (data) => (data.sync.conflicts > 0 ? <NavBadge n={data.sync.conflicts} tone="warn" /> : undefined),
	},
	{ id: "import", labelKey: "nav.import", hint: "移入", icon: TrayArrowDownIcon, group: "connections", descriptionKey: "nav.import.about" },
	{ id: "devices", labelKey: "nav.devices", hint: "端末", icon: DeviceMobileIcon, group: "connections", descriptionKey: "nav.devices.about" },
];

/** `/Home` and `/Discover`, Home's names in the docs and in old links, lead to `/` with their query kept. */
function toHome({ request }: LoaderFunctionArgs): Response {
	return redirect(`/${new URL(request.url).search}`);
}

/**
 * Each page catches its own errors, so one that breaks does not take the sidebar and the other pages with it.
 * And each says how to fetch its code, so that can start before the page is drawn (`PageTransition`).
 */
function guarded(route: RouteObject): RouteObject {
	return { ...route, errorElement: <PageError />, handle: pageHandle(route.element) };
}

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	guarded({ path: "/Setup", element: <SetupPage /> }),
	guarded({ path: "/Splash", element: <SplashPage /> }),
	{
		errorElement: <PageError />,
		element: <MainAppProvider nav={APP_NAV} />,
		children: [
			{ path: "/", element: <HomeRoute /> },
			{ path: "/Home", loader: toHome },
			{ path: "/Discover", loader: toHome },
			{ path: "/Home/Sections", element: <HomeSectionsPage /> },
			{ path: "/Search", element: <SearchPage /> },
			{ path: "/Sources", element: <SourcesPage /> },
			{ path: "/Library", element: <LibraryPage /> },
			{ path: "/Library/Unsorted", element: <UnsortedPage /> },
			{ path: "/People", element: <PeoplePage /> },
			{ path: "/Series/:id", element: <SeriesPage /> },
			{ path: "/People/:id", element: <ProfilePage /> },
			{ path: "/Watch", element: <WatchPage /> },
			{ path: "/Watch/:fileId", element: <WatchPage /> },
			{ path: "/Watch/Arriving/:torrentId", element: <WatchPage /> },
			{ path: "/Watch/Arriving/:torrentId/:index", element: <WatchPage /> },
			{ path: "/Read/:fileId", element: <ReadPage /> },
			{ path: "/Read/Arriving/:torrentId", element: <ReadPage /> },
			{ path: "/Read/Arriving/:torrentId/:index", element: <ReadPage /> },
			{ path: "/History", element: <HistoryPage /> },
			{ path: "/Stats", element: <StadisticsPage /> },
			{ path: "/Settings", element: <SettingsPage /> },
			{ path: "/Calendar", element: <CalendarPage /> },
			{ path: "/Calendar/Planner", element: <PlannerPage /> },
			{ path: "/Calendar/Chart", element: <ChartPage /> },
			{ path: "/Calendar/Recap", element: <RecapPage /> },
			{ path: "/Following", element: <FollowingPage /> },
			{ path: "/Foryou", element: <ForYouPage /> },
			{ path: "/Downloads", element: <DownloadsPage /> },
			{ path: "*", element: <SoonPage /> },
		].map(guarded),
	},
];
