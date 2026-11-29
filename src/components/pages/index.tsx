import loadable from "@loadable/component";

import type { RouteObject } from "react-router";

/* Imports Pages */

const SplashPage = loadable(() => import("./Splash/index.tsx"));
const SetupPage = loadable(() => import("./Setup/index.tsx"));
const HomePage = loadable(() => import("./Home/index.tsx"));

/* Imports Pages */

export const TOTAL_APP_ROUTES: Array<RouteObject> = [
	{ path: "/", element: <HomePage /> },
	{ path: "/setup", element: <SetupPage /> },
	{ path: "/splash", element: <SplashPage /> },
];
