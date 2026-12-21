import { CollapseMotionContext, useCollapseProgress, useCollapseShell, useRailReady } from "@/components/ui/sidebar/utils/useCollapseMotion.ts";
import { LazyMotion, MotionConfig, domMax, m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { COLLAPSED_WIDTH, EXPANDED_WIDTH } from "@/components/ui/sidebar/utils/collapse.ts";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ModeTide, { MODE_TIDE_DURATION_MS, MODE_TIDE_SWAP_MS } from "./parts/ModeTide.tsx";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { resolveEntrancePreset } from "@/components/ui/sidebar/utils/entrance.ts";
import { isTypingTarget } from "@/utils/functions/helpers.ts";
import { readMode, writeMode, fetchSettings } from "@/utils/uiPrefs.ts";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import Ambient from "@/components/ui/Ambient/Ambient.tsx";
import ClipboardMagnetOffer from "@/components/session/parts/ClipboardMagnetOffer.tsx";
import WhenDoneBanner from "@/components/session/parts/WhenDoneBanner.tsx";
import DropAnywhere from "@/components/session/parts/DropAnywhere.tsx";
import Toasts from "@/components/session/parts/Toasts.tsx";
import PageTransition from "./parts/PageTransition.tsx";
import ShellSidebar from "./parts/ShellSidebar.tsx";
import { LayoutContext } from "@/utils/hooks/useLayout.ts";
import { useTheme } from "../ThemeProvider.tsx";

import type { EntranceProp, Mode } from "@/types/common.ts";
import type { CollapseMotion } from "./utils/types.ts";
import type { LayoutState } from "@/types/layout.ts";
import type { NavItemDef } from "@/types/nav.ts";

type MainAppProviderProps = {
	children?: ReactNode;
	forceCollapsed?: boolean;
	/** The app nav (declared in `pages/index.tsx`). Sidebar and ⌘K read it through `useLayout().nav`. */
	nav?: ReadonlyArray<NavItemDef>;
};

const NO_NAV: ReadonlyArray<NavItemDef> = [];

/**
 * App shell: sidebar plus main column, exposed to pages through `useLayout()`.
 *
 * Mount as a children-only wrapper (`<MainAppProvider>{page}</MainAppProvider>`)
 * or as a route layout (no children → `<PageTransition />` over the outlet).
 * Either way it must render inside the router: the sidebar rows are router links.
 * ponytail: the nav arrives as a prop, not an import, because `pages/index.tsx` already imports this shell.
 * A shared width motion value drives the sidebar. The main column is shifted by
 * that same value and sized to the leftover viewport (`calc(100% - sidebar)`),
 * so its right edge stays on screen while the sidebar opens or collapses.
 *
 * Trap: ⌘/Ctrl+B toggles the rail with the same spring as the pointer control;
 * ⌘/Ctrl+L locks now. Reduced motion stays instant. Date follows the clock.
 * Main width has to follow the live sidebar motion value — a fixed
 * `100% - collapsed` width plus a translate overflows the viewport when the
 * sidebar is open.
 *
 * @example
 * ```tsx
 * <MainAppProvider>
 *   <HomePage />
 * </MainAppProvider>
 * ```
 */
export default function MainAppProvider({ children, forceCollapsed = false, nav = NO_NAV }: MainAppProviderProps): ReactNode {
	// Refs
	const tideSwapRef = useRef<number | null>(null);
	const tideEndRef = useRef<number | null>(null);
	const mainRef = useRef<HTMLElement>(null);

	// State
	const [motionMode, setMotionMode] = useState<CollapseMotion>("animate");
	const [tideTarget, setTideTarget] = useState<Mode | null>(null);
	const [entrance, setEntrance] = useState<EntranceProp>("auto");
	const [mode, setModeState] = useState<Mode>(readMode);
	const [tideWave, setTideWave] = useState<number>(0);
	const modeRef = useRef<Mode>(mode);

	// Hooks
	const storeSetCollapsed = useSidebarStore((s) => s.setCollapsed);
	const setHemisphere = useSidebarStore((s) => s.setHemisphere);
	const { theme, setTheme, palette, setPalette } = useTheme();
	const storeCollapsed = useSidebarStore((s) => s.collapsed);
	const hemisphere = useSidebarStore((s) => s.hemisphere);
	const setScene = useSidebarStore((s) => s.setScene);
	const setHour = useSidebarStore((s) => s.setHour);
	const scene = useSidebarStore((s) => s.scene);
	const hour = useSidebarStore((s) => s.hour);
	const reduce = Boolean(useReducedMotion());

	const collapsed = forceCollapsed || storeCollapsed;
	const width = useMotionValue<number>(collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
	const progress = useCollapseProgress(width);
	const mainWidth = useTransform(width, (sidebarWidth) => `calc(100% - ${sidebarWidth}px)`);

	// Constants
	const collapseMotion: CollapseMotion = reduce ? "instant" : motionMode;
	const preset = resolveEntrancePreset(entrance, palette);
	const instant = collapseMotion === "instant";

	// Hooks (width + rail)
	useCollapseShell({ width, collapsed, instant, preset });
	const railReady = useRailReady(width, collapsed);

	// Memoized Functions
	const setMode = useCallback(
		(next: Mode): void => {
			if (next === modeRef.current) return;
			if (tideSwapRef.current !== null) window.clearTimeout(tideSwapRef.current);
			if (tideEndRef.current !== null) window.clearTimeout(tideEndRef.current);

			if (reduce) {
				modeRef.current = next;
				setModeState(next);
				writeMode(next);
				return;
			}

			setTideTarget(next);
			setTideWave((wave) => wave + 1);
			tideSwapRef.current = window.setTimeout(() => {
				modeRef.current = next;
				setModeState(next);
				writeMode(next);
				tideSwapRef.current = null;
			}, MODE_TIDE_SWAP_MS);
			tideEndRef.current = window.setTimeout(() => {
				setTideTarget(null);
				tideEndRef.current = null;
			}, MODE_TIDE_DURATION_MS);
		},
		[reduce],
	);

	const setCollapsed = useCallback(
		(next: boolean): void => {
			setMotionMode("animate");
			storeSetCollapsed(next);
		},
		[storeSetCollapsed],
	);

	const toggleCollapsed = useCallback(
		(_source: "pointer" | "keyboard" = "pointer"): void => {
			setMotionMode("animate");
			storeSetCollapsed(!collapsed);
		},
		[collapsed, storeSetCollapsed],
	);

	const collapseValue = useMemo(() => ({ width, progress, collapsed, instant, preset, railReady }), [width, progress, collapsed, instant, preset, railReady]);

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
			nav,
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
			nav,
		],
	);

	// Functions
	function bindShellShortcuts(): () => void {
		function onKey(event: KeyboardEvent): void {
			if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || isTypingTarget(event.target)) return;
			const key = event.key.toLowerCase();
			if (key === "b") {
				event.preventDefault();
				toggleCollapsed("keyboard");
				return;
			}
			if (key === "l") {
				event.preventDefault();
				useSessionStore.getState().lock();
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
	useEffect(bindShellShortcuts, [toggleCollapsed]);
	useEffect(publishLayout, [value]);

	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled || !settings) return;
			if (settings.mode === "anime" || settings.mode === "manga") {
				modeRef.current = settings.mode;
				setModeState(settings.mode);
				writeMode(settings.mode);
			}
			storeSetCollapsed(settings.sidebar === "collapsed");
		});
		return (): void => {
			cancelled = true;
		};
	}, [storeSetCollapsed]);

	useEffect(() => {
		return (): void => {
			if (tideSwapRef.current !== null) window.clearTimeout(tideSwapRef.current);
			if (tideEndRef.current !== null) window.clearTimeout(tideEndRef.current);
		};
	}, []);

	const content = children ?? <PageTransition />;

	return (
		<LazyMotion features={domMax} strict>
			<MotionConfig reducedMotion="user">
				<LayoutContext.Provider value={value}>
					<CollapseMotionContext.Provider value={collapseValue}>
						<div
							data-enten-shell
							data-mode={mode}
							data-motion={collapseMotion}
							data-collapsed={collapsed || undefined}
							className="group/shell relative h-svh w-full overflow-hidden bg-background text-foreground"
						>
							<div className="absolute inset-y-0 left-0 z-20">
								<ShellSidebar setMotionMode={setMotionMode} />
							</div>
							<m.div
								style={{ x: width, width: mainWidth }}
								className="absolute inset-y-0 left-0 z-0 min-h-0 overflow-hidden group-data-settling/shell:will-change-transform"
							>
								<Ambient />
								<main ref={mainRef} id="enten-main" className="relative z-10 h-full min-h-0 overflow-x-hidden overflow-y-auto bg-transparent">
									{content}
								</main>
							</m.div>
							<m.div style={{ x: width, width: mainWidth }} className="pointer-events-none absolute inset-y-0 left-0 z-30 overflow-hidden">
								<ModeTide target={tideTarget} waveId={tideWave} />
							</m.div>
							<div className="pointer-events-none absolute inset-0 z-40">
								<WhenDoneBanner />
								<ClipboardMagnetOffer />
								<DropAnywhere />
								<Toasts />
							</div>
						</div>
					</CollapseMotionContext.Provider>
				</LayoutContext.Provider>
			</MotionConfig>
		</LazyMotion>
	);
}
