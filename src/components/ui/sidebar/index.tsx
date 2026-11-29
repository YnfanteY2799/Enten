import { PLATE, RAIL_RULE, READ, SIDEBAR_ROOT, SIDEBAR_UI, WASHI } from "./utils/chrome.ts";
import useSeason from "@/components/ui/animated/backgrounds/seasonal/utils/useSeason.ts";
import { useMotionValue, useReducedMotion, useInView, m } from "motion/react";
import { EntranceContext, makeEnterProps } from "./utils/entrance.ts";
import { COLLAPSED_WIDTH, EXPANDED_WIDTH } from "./utils/collapse.ts";
import useSidebarCollapse from "./utils/useSidebarCollapse.ts";
import useSidebarEntrance from "./utils/useSidebarEntrance.ts";
import { useId, useMemo, useRef, type ReactNode } from "react";
import EntranceOverlay from "./parts/EntranceOverlay.tsx";
import SidebarNavGroup from "./parts/SidebarNavGroup.tsx";
import CollapseSheen from "./parts/CollapseSheen.tsx";
import SidebarFooter from "./parts/SidebarFooter.tsx";
import SidebarHeader from "./parts/SidebarHeader.tsx";
import { EMPTY_SIDEBAR_DATA } from "./utils/types.ts";
import useAppPalette from "./utils/useAppPalette.ts";
import useRailFlyout from "./utils/useRailFlyout.ts";
import SidebarScene from "./parts/SidebarScene.tsx";
import useFineHover from "./utils/useFineHover.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ModeSwitch from "./parts/ModeSwitch.tsx";
import RailFlyout from "./parts/RailFlyout.tsx";
import {
	CollapseMotionContext,
	useCollapseProgress,
	useCollapseWidth,
	useOptionalCollapseMotion,
	useRailReady,
} from "./utils/useCollapseMotion.ts";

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
 * @example
 * ```tsx
 * <Sidebar items={defaultNav()} activeId="library" onNavigate={setPage} mode={mode} onModeChange={setMode} collapsed={collapsed} onCollapsedChange={setCollapsed} />
 * ```
 */
export default function Sidebar(props: SidebarProps): ReactNode {
	// Props
	const {
		items,
		activeId,
		onNavigate,
		mode,
		onModeChange,
		collapsed: collapsedPref,
		onCollapsedChange,
		scene = "auto",
		seasonal = true,
		date,
		hemisphere = "north",
		theme = "light",
		onThemeChange,
		data = EMPTY_SIDEBAR_DATA,
		onOpenPalette,
		forceCollapsed = false,
		openFlyoutId = null,
		entrance = "auto",
		animateOnMount = true,
		hour,
		handleCollapseShortcut = true,
		collapseMotion,
		className,
	} = props;

	// Refs
	const rootRef = useRef<HTMLDivElement>(null);

	// Hooks
	const inView = useInView(rootRef, { once: true, amount: 0.15 });
	const reduce = Boolean(useReducedMotion());
	const fineHover = useFineHover();
	const palette = useAppPalette();
	const rawId = useId();
	const parentCollapse = useOptionalCollapseMotion();

	const { collapsed, widthInstant, toggle } = useSidebarCollapse({
		collapsedPref,
		forceCollapsed,
		onCollapsedChange,
		reduce,
		handleCollapseShortcut,
		collapseMotion,
	});

	const { entranceDone, entranceEnabled, entranceValue, resolvedEntrance, entrancePhase } = useSidebarEntrance({
		entrance,
		animateOnMount,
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
	const main = items.filter((item) => item.group === "main");
	const scenePref: ScenePreference = seasonal === false ? "off" : scene;
	const connections = items.filter((item) => item.group === "connections");

	// Dependant Hooks
	const season = useSeason(date ?? new Date(), hemisphere, scenePref, palette);
	const rail = useRailFlyout({ items, collapsed: railReady, reduce, openFlyoutId, activeId });

	// Memoized Constants
	const collapseValue = useMemo(
		() => ({
			width,
			progress,
			collapsed,
			instant: widthInstant,
			preset,
			railReady,
		}),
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
	const connectionsLabelEnter = makeEnterProps(entranceValue, "label", main.length);

	return (
		<EntranceContext.Provider value={entranceValue}>
			<CollapseMotionContext.Provider value={parentCollapse ?? collapseValue}>
				<m.div
					ref={rootRef}
					style={{ width }}
					className="enten-sidebar-host relative h-full min-w-0 shrink-0 overflow-hidden group-data-settling/shell:will-change-[width]">
					<m.aside
						data-collapsed={collapsed || undefined}
						data-motion={widthInstant ? "instant" : "animate"}
						data-scene={season?.id ?? "off"}
						data-hour={typeof hour === "number" ? hour.toFixed(2) : undefined}
						data-entrance={entrancePhase}
						data-entrance-preset={resolvedEntrance}
						aria-label="Sidebar"
						style={{ width: EXPANDED_WIDTH }}
						className={cn("enten-sidebar", SIDEBAR_ROOT, className)}
						{...plateEnter}>
						<div className={PLATE} aria-hidden />
						<div className={WASHI} aria-hidden />
						<EntranceOverlay />
						<CollapseSheen />
						<SidebarScene
							ready={entranceDone || !entranceEnabled}
							hemisphere={hemisphere}
							season={season}
							reduce={reduce}
							date={date}
							hour={hour}
						/>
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

							<nav aria-label="Sections">
								<SidebarNavGroup
									onHoverOpen={rail.onHoverOpen}
									closeFlyout={rail.closeFlyout}
									openFlyout={rail.openFlyout}
									setFocusId={rail.setFocusId}
									hashiraEnter={hashiraEnter}
									setItemRef={rail.setItemRef}
									onItemKey={rail.onItemKey}
									onNavigate={onNavigate}
									focusId={rail.focusId}
									collapsed={collapsed}
									activeId={activeId}
									group={main}
									name="main"
									gooId={gooId}
								/>
							</nav>

							<div className="mt-5 w-full">
								{collapsed ? (
									<m.div className={RAIL_RULE} {...connectionsLabelEnter} />
								) : (
									<m.div
										className="mb-1.5 px-3 text-[10.5px] font-semibold tracking-[0.16em] text-muted-foreground/80 uppercase"
										{...connectionsLabelEnter}>
										Connections
									</m.div>
								)}
								<SidebarNavGroup
									group={connections}
									name="conn"
									indexOffset={main.length}
									activeId={activeId}
									collapsed={collapsed}
									focusId={rail.focusId}
									gooId={gooId}
									hashiraEnter={hashiraEnter}
									setItemRef={rail.setItemRef}
									onNavigate={onNavigate}
									onHoverOpen={rail.onHoverOpen}
									closeFlyout={rail.closeFlyout}
									openFlyout={rail.openFlyout}
									setFocusId={rail.setFocusId}
									onItemKey={rail.onItemKey}
								/>
							</div>

							<SidebarFooter
								data={data}
								mode={mode}
								theme={theme}
								season={season}
								reduce={reduce}
								activeId={activeId}
								fineHover={fineHover}
								collapsed={collapsed}
								backgroundOn={sceneOn}
								onHoverOpen={rail.onHoverOpen}
								closeFlyout={rail.closeFlyout}
								transferEnter={transferEnter}
								onThemeChange={onThemeChange}
								onOpenPalette={onOpenPalette}
								readoutRef={rail.readoutRef}
								seasonEnter={seasonEnter}
								footerEnter={footerEnter}
								onNavigate={onNavigate}
							/>
						</div>
					</m.aside>
				</m.div>

				<RailFlyout
					data={data}
					onEnter={rail.cancelTimers}
					instant={rail.flyoutInstant}
					flyout={railReady ? rail.flyout : null}
					onLeave={(): void => rail.closeFlyout(80)}
				/>
			</CollapseMotionContext.Provider>
		</EntranceContext.Provider>
	);
}
