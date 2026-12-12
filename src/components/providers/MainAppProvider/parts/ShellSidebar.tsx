import { defaultNav } from "@/components/ui/sidebar/utils/defaultNav.tsx";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { idFromPath, openCommandPalette } from "../utils/layoutMode.ts";
import ShellCommandPalette from "./ShellCommandPalette.tsx";
import useTransfers from "@/utils/hooks/useTransfers.ts";
import Sidebar from "@/components/ui/sidebar/index.tsx";
import { useLayout } from "../utils/useLayout.ts";
import { useMemo, type ReactNode } from "react";
import { useLocation } from "react-router";

import type { ShellSidebarProps } from "../utils/types.ts";

/**
 * Binds the shell sidebar to store, theme, transfers and the palette event.
 *
 * Lives inside `AppLayout` so it can call `useLayout()`. Date follows the clock.
 * The palette button dispatches `enten:palette`; `ShellCommandPalette`, mounted
 * beside the sidebar, listens for it. The active item follows the route.
 *
 * @example
 * <ShellSidebar collapseMotion="animate" setMotionMode={setMotionMode} />
 */
export default function ShellSidebar({ collapseMotion, setMotionMode }: ShellSidebarProps): ReactNode {
	// Hooks
	const { mode, setMode, collapsed, setCollapsed, scene, hemisphere, hour, entrance } = useLayout();
	const { theme, setTheme } = useTheme();
	const data = useTransfers();
	const location = useLocation();

	// Constants
	const resolvedTheme = theme === "system" ? undefined : theme;
	const activeId = idFromPath(location.pathname);

	// Memoized Constants
	const items = useMemo(() => {
		const downloadCount = data.transfers.length;
		const syncConflicts = data.sync.conflicts;
		const sourceFailing = data.sources.some((source) => source.health === "failing");
		return defaultNav({ downloadCount, syncConflicts, sourceFailing });
	}, [data]);

	// Functions
	function onCollapsedChange(next: boolean): void {
		setMotionMode("animate");
		setCollapsed(next);
	}

	function onThemeChange(next: "light" | "dark"): void {
		setTheme(next);
	}

	return (
		<>
			<Sidebar
				onCollapsedChange={onCollapsedChange}
				onOpenPalette={openCommandPalette}
				collapseMotion={collapseMotion}
				handleCollapseShortcut={false}
				onThemeChange={onThemeChange}
				hemisphere={hemisphere}
				key={String(entrance)}
				onModeChange={setMode}
				theme={resolvedTheme}
				collapsed={collapsed}
				activeId={activeId}
				entrance={entrance}
				scene={scene}
				items={items}
				data={data}
				mode={mode}
				hour={hour}
			/>
			<ShellCommandPalette />
		</>
	);
}
