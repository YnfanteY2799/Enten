import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import Sidebar from "@/components/ui/sidebar/index.tsx";
import { useLocation, useNavigate } from "react-router";
import { idFromPath } from "../utils/layoutMode.ts";

import type { Hemisphere, Mode, SidebarData, SidebarItemDef } from "@/components/ui/sidebar/utils/types.ts";
import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { EntranceProp } from "@/components/ui/sidebar/utils/entrance.ts";
import type { ReactNode } from "react";

export type RoutedSidebarProps = {
	items: Array<SidebarItemDef>;
	activeId?: string;
	onNavigate?: (id: string) => void;
	data?: SidebarData;
	onOpenPalette?: () => void;
	entrance: EntranceProp;
	scene: ScenePreference;
	forceCollapsed: boolean;
	hour: number | null;
	date?: Date;
	hemisphere: Hemisphere;
	mode: Mode;
	setMode: (mode: Mode) => void;
	collapsed: boolean;
	setCollapsed: (collapsed: boolean) => void;
	setMotionMode: (mode: "animate" | "instant") => void;
	resolvedTheme?: "light" | "dark";
	collapseMotion: "animate" | "instant";
};

/**
 * Sidebar wired to the current react-router location and navigate.
 *
 * Trap: only mount this inside a router; `useNavigate` will throw otherwise.
 *
 * @example
 * ```tsx
 * {inRouter ? <RoutedSidebar items={items} ... /> : <LayoutSidebar items={items} ... />}
 * ```
 */
export default function RoutedSidebar({
	items,
	activeId: activeIdProp,
	onNavigate: onNavigateProp,
	data,
	onOpenPalette,
	entrance,
	scene,
	forceCollapsed,
	hour,
	date,
	hemisphere,
	mode,
	setMode,
	collapsed,
	setCollapsed,
	setMotionMode,
	resolvedTheme,
	collapseMotion,
}: RoutedSidebarProps): ReactNode {
	// Hooks
	const navigate = useNavigate();
	const location = useLocation();
	const { setTheme } = useTheme();

	// Constants
	const activeId = activeIdProp ?? idFromPath(location.pathname);
	const onNavigate =
		onNavigateProp ??
		((id: string): void => {
			void navigate(id === "home" ? "/" : `/${id}`);
		});

	return (
		<Sidebar
			items={items}
			activeId={activeId}
			onNavigate={onNavigate}
			mode={mode}
			onModeChange={setMode}
			collapsed={collapsed}
			onCollapsedChange={(next: boolean): void => {
				setMotionMode("animate");
				setCollapsed(next);
			}}
			scene={scene}
			theme={resolvedTheme}
			onThemeChange={(next: "light" | "dark"): void => setTheme(next)}
			data={data}
			onOpenPalette={onOpenPalette}
			forceCollapsed={forceCollapsed}
			entrance={entrance}
			hour={hour ?? undefined}
			date={date}
			hemisphere={hemisphere}
			handleCollapseShortcut={false}
			collapseMotion={collapseMotion}
		/>
	);
}
