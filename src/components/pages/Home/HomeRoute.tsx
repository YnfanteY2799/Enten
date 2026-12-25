import { Navigate, useLocation } from "react-router";
import { readSetupDone } from "@/utils/uiPrefs.ts";
import HomePage from "@/components/pages/Home/index.tsx";

import type { ReactNode } from "react";

/**
 * Home at `/`. First-run (no `setupDone`) bounces through Splash so Splash → Setup stays the gate.
 * `/Home` and `/Discover`, its names in the docs and in old links, lead here with their query kept (`/Home?edit=1`).
 */
export default function HomeRoute(): ReactNode {
	// Hooks
	const { pathname, search } = useLocation();

	if (!readSetupDone()) return <Navigate to="/Splash" replace />;
	return pathname === "/" ? <HomePage /> : <Navigate to={{ pathname: "/", search }} replace />;
}
