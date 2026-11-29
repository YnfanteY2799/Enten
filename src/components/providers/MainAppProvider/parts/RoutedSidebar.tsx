import { useLocation, useNavigate } from "react-router";
import { idFromPath } from "../utils/layoutMode.ts";
import ShellSidebar from "./ShellSidebar.tsx";

import type { CollapseMotion } from "../utils/types.ts";
import type { ReactNode } from "react";

type RoutedSidebarProps = {
	collapseMotion: CollapseMotion;
	setMotionMode: (mode: CollapseMotion) => void;
};

/**
 * Maps the current route to the sidebar active item and navigates on click.
 *
 * @example
 * <RoutedSidebar collapseMotion="animate" setMotionMode={setMotionMode} />
 */
export default function RoutedSidebar({ collapseMotion, setMotionMode }: RoutedSidebarProps): ReactNode {
	// Hooks
	const navigate = useNavigate();
	const location = useLocation();

	// Functions
	function onNavigate(id: string): void {
		void navigate(id === "home" ? "/" : `/${id}`);
	}

	return (
		<ShellSidebar
			onNavigate={onNavigate}
			setMotionMode={setMotionMode}
			collapseMotion={collapseMotion}
			activeId={idFromPath(location.pathname)}
		/>
	);
}
