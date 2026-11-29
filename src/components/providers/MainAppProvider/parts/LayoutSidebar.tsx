import RoutedSidebar, { type RoutedSidebarProps } from "./RoutedSidebar.tsx";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import Sidebar from "@/components/ui/sidebar/index.tsx";

import { noopNav } from "../utils/layoutMode.ts";

import type { ReactNode } from "react";

export type LayoutSidebarProps = RoutedSidebarProps & {
	inRouter: boolean;
};

/**
 * Chooses the router-aware sidebar or a plain wrapper with the same props.
 *
 * Trap: router hooks live in `RoutedSidebar`, not here, so this file can
 * render outside a router without throwing.
 *
 * @example
 * ```tsx
 * <LayoutSidebar inRouter={inRouter} items={navItems} ... />
 * ```
 */
export default function LayoutSidebar({ inRouter, ...rest }: LayoutSidebarProps): ReactNode {
	// Hooks
	const { setTheme } = useTheme();

	if (inRouter) return <RoutedSidebar {...rest} />;

	return (
		<Sidebar
			items={rest.items}
			activeId={rest.activeId ?? "home"}
			onNavigate={rest.onNavigate ?? noopNav}
			mode={rest.mode}
			onModeChange={rest.setMode}
			collapsed={rest.collapsed}
			onCollapsedChange={(next: boolean): void => {
				rest.setMotionMode("animate");
				rest.setCollapsed(next);
			}}
			scene={rest.scene}
			theme={rest.resolvedTheme}
			onThemeChange={(next: "light" | "dark"): void => setTheme(next)}
			data={rest.data}
			onOpenPalette={rest.onOpenPalette}
			forceCollapsed={rest.forceCollapsed}
			entrance={rest.entrance}
			hour={rest.hour ?? undefined}
			date={rest.date}
			hemisphere={rest.hemisphere}
			handleCollapseShortcut={false}
			collapseMotion={rest.collapseMotion}
		/>
	);
}
