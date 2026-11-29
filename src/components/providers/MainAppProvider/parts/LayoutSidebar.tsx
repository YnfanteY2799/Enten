import { useState, type ReactNode } from "react";
import RoutedSidebar from "./RoutedSidebar.tsx";
import ShellSidebar from "./ShellSidebar.tsx";

import type { LayoutSidebarProps } from "../utils/types.ts";

/**
 * Chooses the router-aware sidebar or a local active-id when no router is present.
 *
 * @example
 * <LayoutSidebar inRouter={inRouter} collapseMotion={collapseMotion} setMotionMode={setMotionMode} />
 */
export default function LayoutSidebar({ inRouter, collapseMotion, setMotionMode }: LayoutSidebarProps): ReactNode {
	// State
	const [activeId, setActiveId] = useState<string>("home");

	if (inRouter) {
		return <RoutedSidebar collapseMotion={collapseMotion} setMotionMode={setMotionMode} />;
	}

	return <ShellSidebar activeId={activeId} onNavigate={setActiveId} collapseMotion={collapseMotion} setMotionMode={setMotionMode} />;
}
