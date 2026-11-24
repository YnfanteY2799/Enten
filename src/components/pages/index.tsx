import loadable from "@loadable/component";

import type { RouteObject } from "react-router";

/* Imports Pages */

const SplashPage = loadable(() => import("./Splash/index.tsx"));

/* Imports Pages */

export const TOTAL_APP_ROUTES: Array<RouteObject> = [{ path: "/", element: <SplashPage /> }];
