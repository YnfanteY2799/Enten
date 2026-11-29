import { lazy } from "react";

import type { RouteObject } from "react-router";

/* Imports Pages */

const SplashPage = lazy(() => import("./Splash/index.tsx"));
const SetupPage = lazy(() => import("./Setup/index.tsx"));
const HomePage = lazy(() => import("./Home/index.tsx"));

/* Imports Pages */

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	{ path: "/", element: <HomePage /> },
	{ path: "/setup", element: <SetupPage /> },
	{ path: "/splash", element: <SplashPage /> },
];
