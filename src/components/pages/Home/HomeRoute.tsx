import { readSetupDone } from "@/components/pages/Setup/utils/setup.ts";
import HomePage from "@/components/pages/Home/index.tsx";
import { Navigate } from "react-router";

import type { ReactNode } from "react";

/**
 * Home at `/`. First-run (no `setupDone`) bounces through Splash so Splash → Setup stays the gate.
 */
export default function HomeRoute(): ReactNode {
	if (!readSetupDone()) return <Navigate to="/Splash" replace />;
	return <HomePage />;
}
