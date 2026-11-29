import { defaultNav } from "@/components/ui/sidebar/utils/defaultNav.tsx";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { openCommandPalette } from "../utils/layoutMode.ts";
import useTransfers from "@/utils/hooks/useTransfers.ts";
import Sidebar from "@/components/ui/sidebar/index.tsx";
import { useLayout } from "../utils/useLayout.ts";
import { useMemo, type ReactNode } from "react";

import type { ShellSidebarProps } from "../utils/types.ts";

/**
 * Binds the shell sidebar to store, theme, transfers and the palette event.
 *
 * Lives inside `AppLayout` so it can call `useLayout()`. Date follows the clock.
 * The palette button dispatches `enten:open-palette`; a future palette can
 * listen without a prop on `AppLayout`.
 *
 * @example
 * <ShellSidebar activeId="home" onNavigate={setActiveId} collapseMotion="animate" setMotionMode={setMotionMode} />
 */
export default function ShellSidebar({ activeId, onNavigate, collapseMotion, setMotionMode }: ShellSidebarProps): ReactNode {
	// Hooks
	const { mode, setMode, collapsed, setCollapsed, scene, hemisphere, hour, entrance } = useLayout();
	const { theme, setTheme } = useTheme();
	const data = useTransfers();

	// Constants
	const resolvedTheme = theme === "system" ? undefined : theme;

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
		<Sidebar
			key={String(entrance)}
			items={items}
			activeId={activeId}
			onNavigate={onNavigate}
			data={data}
			mode={mode}
			onModeChange={setMode}
			theme={resolvedTheme}
			onThemeChange={onThemeChange}
			collapsed={collapsed}
			onCollapsedChange={onCollapsedChange}
			collapseMotion={collapseMotion}
			handleCollapseShortcut={false}
			onOpenPalette={openCommandPalette}
			entrance={entrance}
			scene={scene}
			hour={hour ?? undefined}
			hemisphere={hemisphere}
		/>
	);
}
