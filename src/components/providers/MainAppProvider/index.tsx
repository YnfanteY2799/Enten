import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LazyMotion, MotionConfig, domMax, useReducedMotion } from "motion/react";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { Outlet, useInRouterContext } from "react-router";
import { readMode, writeMode } from "./utils/layoutMode";
import LayoutSidebar from "./parts/LayoutSidebar.tsx";
import { useTheme } from "../ThemeProvider";

import type { EntranceProp } from "@/components/ui/sidebar/utils/entrance";
import type { CollapseMotion, LayoutState } from "./utils/types.ts";
import type { Mode } from "@/components/ui/sidebar/utils/types.ts";
import { LayoutContext } from "./utils/useLayout.ts";

export default function MainAppProvider({ children }: { children: ReactNode }): ReactNode {
	// Refs
	const mainRef = useRef<HTMLElement>(null);

	// State
	const [mode, setModeState] = useState<Mode>(readMode);
	const [entrance, setEntrance] = useState<EntranceProp>("auto");
	const [motionMode, setMotionMode] = useState<CollapseMotion>("animate");

	// Hooks
	const setHemisphere = useSidebarStore((s) => s.setHemisphere);
	const { theme, setTheme, palette, setPalette } = useTheme();
	const setCollapsed = useSidebarStore((s) => s.setCollapsed);
	const hemisphere = useSidebarStore((s) => s.hemisphere);
	const collapsed = useSidebarStore((s) => s.collapsed);
	const setScene = useSidebarStore((s) => s.setScene);
	const setHour = useSidebarStore((s) => s.setHour);
	const scene = useSidebarStore((s) => s.scene);
	const hour = useSidebarStore((s) => s.hour);
	const reduce = Boolean(useReducedMotion());
	const inRouter = useInRouterContext();

	// Constants
	const collapseMotion: CollapseMotion = reduce ? "instant" : motionMode;

	// Memoized Functions
	const setMode = useCallback((next: Mode): void => {
		setModeState(next);
		writeMode(next);
	}, []);

	const toggleCollapsed = useCallback(
		(source: "pointer" | "keyboard" = "pointer"): void => {
			setMotionMode(source === "keyboard" ? "instant" : "animate");
			setCollapsed(!collapsed);
		},
		[collapsed, setCollapsed],
	);

	const value = useMemo<LayoutState>(
		() => ({
			collapsed,
			setCollapsed,
			toggleCollapsed,
			scene,
			setScene,
			hemisphere,
			setHemisphere,
			palette,
			setPalette,
			theme,
			setTheme,
			mode,
			setMode,
			hour,
			setHour,
			entrance,
			setEntrance,
			mainRef,
		}),
		[
			collapsed,
			setCollapsed,
			toggleCollapsed,
			scene,
			setScene,
			hemisphere,
			setHemisphere,
			palette,
			setPalette,
			theme,
			setTheme,
			mode,
			setMode,
			hour,
			setHour,
			entrance,
		],
	);

	// Functions
	function bindCollapseShortcut(): () => void {
		function onKey(event: KeyboardEvent): void {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
				event.preventDefault();
				toggleCollapsed("keyboard");
			}
		}
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}

	function publishLayout(): () => void {
		window.__entenLayout = value;
		return (): void => {
			delete window.__entenLayout;
		};
	}

	// Effects
	useEffect(bindCollapseShortcut, [toggleCollapsed]);
	useEffect(publishLayout, [value]);

	const content = children ?? (inRouter ? <Outlet /> : null);

	return (
		<LazyMotion features={domMax} strict>
			<MotionConfig reducedMotion="user">
				<LayoutContext.Provider value={value}>
					<div
						data-mode={mode}
						data-motion={collapseMotion}
						data-collapsed={collapsed || undefined}
						className="flex h-svh w-full overflow-hidden bg-background text-foreground">
						<LayoutSidebar inRouter={inRouter} collapseMotion={collapseMotion} setMotionMode={setMotionMode} />
						<main ref={mainRef} id="enten-main" className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
							{content}
						</main>
					</div>
				</LayoutContext.Provider>
			</MotionConfig>
		</LazyMotion>
	);
}
