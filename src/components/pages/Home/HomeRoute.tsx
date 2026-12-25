import { Navigate } from "react-router";
import { readSetupDone } from "@/utils/uiPrefs.ts";
import HomePage from "@/components/pages/Home/index.tsx";

import type { ReactNode } from "react";

/**
 * Home at `/`. First-run (no `setupDone`) bounces through Splash so Splash → Setup stays the gate.
 *
 * Trap: never read the address here. A page that fades out still renders, with the address of the next one: a redirect that looks at it
 * brings everybody back to Home. `/Home` and `/Discover` are redirected by the router instead (`toHome`).
 */
export default function HomeRoute(): ReactNode {
	return readSetupDone() ? <HomePage /> : <Navigate to="/Splash" replace />;
}
