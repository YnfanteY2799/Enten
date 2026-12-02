import { lazy } from "react";

import type { RouteObject } from "react-router";

/* Imports Pages */

const SplashPage = lazy(() => import("./Splash/index.tsx"));
const SetupPage = lazy(() => import("./Setup/index.tsx"));
const HomePage = lazy(() => import("./Home/index.tsx"));
const SettingsPage = lazy(() => import("./Settings/index.tsx"));

/* Imports Pages */

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	{ path: "/", element: <HomePage /> },
	{ path: "/Setup", element: <SetupPage /> },
	{ path: "/Splash", element: <SplashPage /> },
	{ path: "/Settings", element: <SettingsPage /> },
];
