import { findActiveChild } from "@/components/ui/sidebar/utils/activeChild.ts";
import { resolveNav } from "@/components/ui/sidebar/utils/resolveNav.ts";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { idFromPath, openCommandPalette } from "../utils/layoutMode.ts";
import ShellCommandPalette from "./ShellCommandPalette.tsx";
import SessionOverlays from "@/components/session/index.tsx";
import useTransfers from "@/utils/hooks/useTransfers.ts";
import Sidebar from "@/components/ui/sidebar/index.tsx";
import { useLayout } from "../utils/useLayout.ts";
import { useEffect, useMemo, type ReactNode } from "react";
import { useLocation } from "react-router";

import type { ShellSidebarProps } from "../utils/types.ts";

/**
 * Binds the shell sidebar to store, theme, transfers and the palette event.
 *
 * Lives inside `AppLayout` so it can call `useLayout()`. Date follows the clock.
 * The palette button dispatches `enten:palette`; `ShellCommandPalette`, mounted
 * beside the sidebar, listens for it. The active item (and child row) follows the route,
 * and landing on a child (or expanding the rail on one) opens its parent's group.
 *
 * @example
 * <ShellSidebar setMotionMode={setMotionMode} />
 */
export default function ShellSidebar({ setMotionMode }: ShellSidebarProps): ReactNode {
	// Hooks
	const { mode, setMode, collapsed, setCollapsed, scene, hemisphere, hour, entrance, nav } = useLayout();
	const { theme, setTheme } = useTheme();
	const data = useTransfers();
	const location = useLocation();
	const navOpen = useSidebarStore((s) => s.navOpen);
	const setNavOpen = useSidebarStore((s) => s.setNavOpen);

	// Constants
	const resolvedTheme = theme === "system" ? undefined : theme;

	// Memoized Constants
	const items = useMemo(() => resolveNav(nav, data), [nav, data]);

	// Constants (derived)
	const activeChild = findActiveChild(items, location.pathname, location.search);
	const activeId = activeChild?.parentId ?? idFromPath(location.pathname);
	const activeParent = activeChild?.parentId;

	// Functions
	function onCollapsedChange(next: boolean): void {
		setMotionMode("animate");
		setCollapsed(next);
	}

	function onThemeChange(next: "light" | "dark"): void {
		setTheme(next);
	}

	// Effects
	// Landing on a child opens its group, and expanding the rail again re-opens the active child's group even if it was closed
	// by hand. The rail only hides groups (it never edits `navOpen`), so every other group the user opened is still open.
	useEffect(() => {
		if (activeParent !== undefined && !collapsed) setNavOpen(activeParent, true);
	}, [activeParent, collapsed, setNavOpen]);

	return (
		<>
			<Sidebar
				onCollapsedChange={onCollapsedChange}
				onOpenPalette={openCommandPalette}
				onThemeChange={onThemeChange}
				hemisphere={hemisphere}
				key={String(entrance)}
				onModeChange={setMode}
				theme={resolvedTheme}
				activeId={activeId}
				activeChildId={activeChild?.childId}
				onOpenChange={setNavOpen}
				openIds={navOpen}
				entrance={entrance}
				scene={scene}
				items={items}
				data={data}
				mode={mode}
				hour={hour}
			/>
			<SessionOverlays />
			<ShellCommandPalette />
		</>
	);
}
