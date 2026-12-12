// import { HouseIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr";
import MainAppProvider from "@/components/providers/MainAppProvider/index.tsx";
import { lazy } from "react";

import type { RouteObject } from "react-router";

/* Imports Pages */

const SettingsPage = lazy(() => import("./Settings/index.tsx"));
const SourcesPage = lazy(() => import("./Sources/index.tsx"));
const SplashPage = lazy(() => import("./Splash/index.tsx"));
const SetupPage = lazy(() => import("./Setup/index.tsx"));
const HomeRoute = lazy(() => import("./Home/HomeRoute.tsx"));

// const totalAppNavOptions: Array<unknown> = [
// 	{ id: "home", label: "Home", icon: HouseIcon, group: "main", description: "Pick up where you left off and see what's new from Following." },
// 	{ id: "search", label: "Search", icon: MagnifyingGlassIcon, group: "main", flyout: "search" },
// ];

/* Imports Pages */

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	{ path: "/Setup", element: <SetupPage /> },
	{ path: "/Splash", element: <SplashPage /> },
	{
		element: <MainAppProvider />,
		children: [
			{ path: "/", element: <HomeRoute /> },
			{ path: "/Sources", element: <SourcesPage /> },
			{ path: "/Settings", element: <SettingsPage /> },
		],
	},
];
