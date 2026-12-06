import { lazy } from "react";

import type { RouteObject } from "react-router";

/* Imports Pages */

const SettingsPage = lazy(() => import("./Settings/index.tsx"));
const SourcesPage = lazy(() => import("./Sources/index.tsx"));
const SplashPage = lazy(() => import("./Splash/index.tsx"));
const SetupPage = lazy(() => import("./Setup/index.tsx"));
const HomePage = lazy(() => import("./Home/index.tsx"));

/* Imports Pages */

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	{ path: "/", element: <HomePage /> },
	{ path: "/Setup", element: <SetupPage /> },
	{ path: "/Splash", element: <SplashPage /> },
	{ path: "/Sources", element: <SourcesPage /> },
	{ path: "/Settings", element: <SettingsPage /> },
];
