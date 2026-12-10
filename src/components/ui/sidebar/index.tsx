import { useOptionalCollapseMotion, CollapseMotionContext, useCollapseProgress, useCollapseWidth, useRailReady } from "./utils/useCollapseMotion.ts";
import useSeason from "@/components/ui/animated/backgrounds/seasonal/utils/useSeason.ts";
import { PLATE, READ, SIDEBAR_ROOT, SIDEBAR_UI, WASHI } from "./utils/chrome.ts";
import { useMotionValue, useReducedMotion, useInView, m } from "motion/react";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { EntranceContext, makeEnterProps } from "./utils/entrance.ts";
import { COLLAPSED_WIDTH, EXPANDED_WIDTH } from "./utils/collapse.ts";
import NotificationsPanel from "./parts/NotificationsPanel.tsx";
import useSidebarCollapse from "./utils/useSidebarCollapse.ts";
import useSidebarEntrance from "./utils/useSidebarEntrance.ts";
import { useId, useMemo, useRef, type ReactNode } from "react";
import EntranceOverlay from "./parts/EntranceOverlay.tsx";
import SidebarSections from "./parts/SidebarSections.tsx";
import { EMPTY_SIDEBAR_DATA } from "./utils/utils.ts";
import CollapseSheen from "./parts/CollapseSheen.tsx";
import SidebarFooter from "./parts/SidebarFooter.tsx";
import SidebarHeader from "./parts/SidebarHeader.tsx";
import useAppPalette from "./utils/useAppPalette.ts";
import useRailFlyout from "./utils/useRailFlyout.ts";
import SidebarScene from "./parts/SidebarScene.tsx";
import useFineHover from "./utils/useFineHover.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ModeSwitch from "./parts/ModeSwitch.tsx";
import RailFlyout from "./parts/RailFlyout.tsx";
import LockScreen from "./parts/LockScreen.tsx";

import type { ScenePreference } from "../animated/backgrounds/seasonal/utils/types.ts";
import type { SidebarProps } from "./utils/sidebar-types.ts";

/**
 * Enten app sidebar: expanded list or collapsed interactive rail, with a
 * seasonal (or Jazz / Tokyo) canvas behind a frosted readability layer.
 *
 * Trap: ⌘/Ctrl+B is instant because it is a frequent shortcut. The pointer
 * toggle is a preset-matched choreography (width + staggered labels) driven
 * by a shared motion value so the main column can stay in sync.
 *
 * Tooltips: the icon-only controls (collapse toggle, mode switch in the rail,
 * settings, theme, palette in the rail) share one `Tooltip.Provider` placed on the
 * right with the same 10px gap the rail flyouts use. Rail nav items open a
 * flyout instead, and expanded rows show their label, so neither gets a tooltip.
 * Nest no second provider under this one.
 *
 * The bell's notifications panel and the lock screen are mounted here too, so the
 * sidebar owns everything its buttons open. Their data is placeholder state in
 * `utils/sidebarPlaceholders.ts`.
 *
 * @example
 * ```tsx
 * <Sidebar items={defaultNav()} activeId="library" onNavigate={setPage} mode={mode} onModeChange={setMode} collapsed={collapsed} onCollapsedChange={setCollapsed} />
 * ```
 */
export default function Sidebar(props: SidebarProps): ReactNode {
	// Props
	const {
		handleCollapseShortcut = true,
		data = EMPTY_SIDEBAR_DATA,
		collapsed: collapsedPref,
		forceCollapsed = false,
		animateOnMount = true,
		hemisphere = "north",
		openFlyoutId = null,
		onCollapsedChange,
		entrance = "auto",
		seasonal = true,
		theme = "light",
		collapseMotion,
		scene = "auto",
		onThemeChange,
		onOpenPalette,
		onModeChange,
		onNavigate,
		className,
		activeId,
		items,
		mode,
		date,
		hour,
	} = props;

	// Refs
	const rootRef = useRef<HTMLDivElement>(null);

	// Hooks
	const inView = useInView(rootRef, { once: true, amount: 0.15 });
	const parentCollapse = useOptionalCollapseMotion();
	const reduce = Boolean(useReducedMotion());
	const fineHover = useFineHover();
	const palette = useAppPalette();
	const rawId = useId();

	const { collapsed, widthInstant, toggle } = useSidebarCollapse({
		handleCollapseShortcut,
		onCollapsedChange,
		collapseMotion,
		forceCollapsed,
		collapsedPref,
		reduce,
	});

	const { entranceDone, entranceEnabled, entranceValue, resolvedEntrance, entrancePhase } = useSidebarEntrance({
		animateOnMount,
		entrance,
		palette,
		reduce,
		inView,
	});

	const preset = resolvedEntrance;
	const localWidth = useMotionValue<number>(collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
	const width = parentCollapse?.width ?? localWidth;
	const localProgress = useCollapseProgress(width);
	const progress = parentCollapse?.progress ?? localProgress;
	useCollapseWidth({ width, collapsed, instant: widthInstant, preset, enabled: !parentCollapse });
	const railReady = useRailReady(width, collapsed);

	// Constants
	const gooId = rawId.replace(/:/g, "");
	const scenePref: ScenePreference = seasonal === false ? "off" : scene;

	// Dependant Hooks
	const season = useSeason(date ?? new Date(), hemisphere, scenePref, palette);
	const rail = useRailFlyout({ items, collapsed: railReady, reduce, openFlyoutId, activeId });

	// Memoized Constants
	const collapseValue = useMemo(
		() => ({ width, progress, collapsed, instant: widthInstant, preset, railReady }),
		[width, progress, collapsed, widthInstant, preset, railReady],
	);

	// Constants (derived)
	const sceneOn = season !== null;
	const modeEnter = makeEnterProps(entranceValue, "mode");
	const plateEnter = makeEnterProps(entranceValue, "plate");
	const headerEnter = makeEnterProps(entranceValue, "header");
	const seasonEnter = makeEnterProps(entranceValue, "season");
	const footerEnter = makeEnterProps(entranceValue, "footer");
	const hashiraEnter = makeEnterProps(entranceValue, "hashira");
	const transferEnter = makeEnterProps(entranceValue, "transfer");

	return (
		<EntranceContext.Provider value={entranceValue}>
			<CollapseMotionContext.Provider value={parentCollapse ?? collapseValue}>
				<Tooltip.Provider delay={200} side="right" align="center" sideOffset={10} preset="snappy">
					<m.div
						ref={rootRef}
						style={{ width }}
						className="enten-sidebar-host relative h-full min-w-0 shrink-0 overflow-hidden group-data-settling/shell:will-change-[width]"
					>
						<m.aside
							data-hour={typeof hour === "number" ? hour.toFixed(2) : undefined}
							className={cn("enten-sidebar", SIDEBAR_ROOT, className)}
							data-motion={widthInstant ? "instant" : "animate"}
							data-entrance-preset={resolvedEntrance}
							data-collapsed={collapsed || undefined}
							style={{ width: EXPANDED_WIDTH }}
							data-scene={season?.id ?? "off"}
							data-entrance={entrancePhase}
							aria-label="Sidebar"
							{...plateEnter}
						>
							<div className={PLATE} aria-hidden />
							<div className={WASHI} aria-hidden />
							<EntranceOverlay />x
							<CollapseSheen />
							<SidebarScene ready={entranceDone || !entranceEnabled} hemisphere={hemisphere} season={season} reduce={reduce} date={date} hour={hour} />
							<div className={READ} aria-hidden />
							<div className={SIDEBAR_UI}>
								<SidebarHeader
									onNavigateHome={(): void => onNavigate("home")}
									onToggle={(): void => toggle("pointer")}
									forceCollapsed={forceCollapsed}
									headerEnter={headerEnter}
									collapsed={collapsed}
									fineHover={fineHover}
									reduce={reduce}
									mode={mode}
								/>

								<m.div className={cn("mb-5", collapsed && "ml-1.5")} {...modeEnter}>
									<ModeSwitch mode={mode} onModeChange={onModeChange} compact={collapsed} />
								</m.div>

								<SidebarSections
									hashiraEnter={hashiraEnter}
									onNavigate={onNavigate}
									collapsed={collapsed}
									activeId={activeId}
									gooId={gooId}
									items={items}
									rail={rail}
								/>

								<SidebarFooter
									onHoverOpen={rail.onHoverOpen}
									closeFlyout={rail.closeFlyout}
									transferEnter={transferEnter}
									onThemeChange={onThemeChange}
									onOpenPalette={onOpenPalette}
									readoutRef={rail.readoutRef}
									seasonEnter={seasonEnter}
									footerEnter={footerEnter}
									onNavigate={onNavigate}
									backgroundOn={sceneOn}
									fineHover={fineHover}
									collapsed={collapsed}
									activeId={activeId}
									season={season}
									reduce={reduce}
									theme={theme}
									data={data}
									mode={mode}
								/>
							</div>
						</m.aside>
					</m.div>

					<RailFlyout
						data={data}
						season={season}
						onEnter={rail.cancelTimers}
						instant={rail.flyoutInstant}
						flyout={railReady ? rail.flyout : null}
						onLeave={(): void => rail.closeFlyout(80)}
					/>
					<NotificationsPanel onNavigate={onNavigate} />
					<LockScreen />
				</Tooltip.Provider>
			</CollapseMotionContext.Provider>
		</EntranceContext.Provider>
	);
}
