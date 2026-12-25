import { findActiveChild } from "@/components/ui/sidebar/utils/activeChild.ts";
import { useCollapseMotion } from "@/components/ui/sidebar/utils/useCollapseMotion.ts";
import { resolveNav } from "@/components/ui/sidebar/utils/resolveNav.ts";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { openCommandPalette, idFromPath } from "@/utils/functions/helpers.ts";
import ShellCommandPalette from "./ShellCommandPalette.tsx";
import SessionOverlays from "@/components/session/index.tsx";
import useSidebarData from "@/utils/hooks/useSidebarData.ts";
import Sidebar from "@/components/ui/sidebar/index.tsx";
import { transitionTheme, type ThemeOrigin } from "@/utils/functions/themeTransition.ts";
import useResolvedDark from "@/components/ui/theme/useResolvedDark.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";

import type { ShellSidebarProps } from "../utils/types.ts";

/**
 * Binds the shell sidebar to store, theme, live data and the palette event.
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
	// Refs
	const pending = useRef<"light" | "dark" | null>(null);

	// Hooks
	const { mode, setMode, setCollapsed, scene, hemisphere, hour, entrance, nav } = useLayout();
	const { collapsed } = useCollapseMotion();
	const { theme, setTheme } = useTheme();
	const data = useSidebarData(mode);
	const location = useLocation();
	const t = useT();
	const navOpen = useSidebarStore((s) => s.navOpen);
	const setNavOpen = useSidebarStore((s) => s.setNavOpen);

	// Constants
	const resolvedDark = useResolvedDark(theme);
	const resolvedTheme = resolvedDark ? "dark" : "light";

	// Memoized Constants
	const items = useMemo(() => resolveNav(nav, data, t), [nav, data, t]);

	// Constants (derived)
	const activeChild = findActiveChild(items, location.pathname, location.search);
	const activeId = activeChild?.parentId ?? idFromPath(location.pathname);
	const activeParent = activeChild?.parentId;

	// Functions
	function onCollapsedChange(next: boolean): void {
		setMotionMode("animate");
		setCollapsed(next);
	}

	// The sidebar button computes its target from the last rendered theme, but the swap lands a frame later.
	// A second click before then flips the pending target instead of repeating it; the swap that reaches the target clears it.
	function onThemeChange(next: "light" | "dark", origin?: ThemeOrigin): void {
		const target = pending.current === null ? next : pending.current === "dark" ? "light" : "dark";
		pending.current = target;
		transitionTheme((): void => {
			if (pending.current === target) pending.current = null;
			setTheme(target);
		}, origin);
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
