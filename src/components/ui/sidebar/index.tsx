import { PLATE, RAIL_RULE, READ, SIDEBAR_ROOT, SIDEBAR_UI, WASHI } from "./utils/chrome.ts";
import useSeason from "@/components/ui/animated/backgrounds/seasonal/utils/useSeason.ts";
import { EntranceContext, makeEnterProps } from "./utils/entrance.ts";
import { DURATION, EASE_OUT, SIDEBAR_WIDTH } from "./utils/motion.ts";
import useSidebarCollapse from "./utils/useSidebarCollapse.ts";
import useSidebarEntrance from "./utils/useSidebarEntrance.ts";
import { m, useInView, useReducedMotion } from "motion/react";
import EntranceOverlay from "./parts/EntranceOverlay.tsx";
import SidebarNavGroup from "./parts/SidebarNavGroup.tsx";
import { useId, useRef, type ReactNode } from "react";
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

import type { ScenePreference } from "../animated/backgrounds/seasonal/utils/types.ts";
import type { SidebarProps } from "./utils/sidebar-types.ts";

/**
 * Enten app sidebar: expanded list or collapsed interactive rail, with a
 * seasonal (or Jazz / Tokyo) canvas behind a frosted readability layer.
 *
 * Trap: ⌘/Ctrl+B is instant; the pointer toggle is a 200ms ease-out.
 * `forceCollapsed` does not write the saved preference. Entrance plays once.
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

	// Constants
	const gooId = rawId.replace(/:/g, "");
	const main = items.filter((item) => item.group === "main");
	const scenePref: ScenePreference = seasonal === false ? "off" : scene;
	const connections = items.filter((item) => item.group === "connections");

	// Dependant Hooks
	const season = useSeason(date ?? new Date(), hemisphere, scenePref, palette);
	const rail = useRailFlyout({ items, collapsed, reduce, openFlyoutId, activeId });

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
	const width = collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.expanded;

	return (
		<EntranceContext.Provider value={entranceValue}>
			<m.div
				ref={rootRef}
				layout="size"
				style={{ width }}
				className="enten-sidebar-host relative h-full shrink-0"
				transition={widthInstant ? { duration: 0 } : { duration: DURATION.collapse, ease: EASE_OUT }}>
				<m.aside
					data-collapsed={collapsed || undefined}
					data-motion={widthInstant ? "instant" : "animate"}
					data-scene={season?.id ?? "off"}
					data-hour={typeof hour === "number" ? hour.toFixed(2) : undefined}
					data-entrance={entrancePhase}
					data-entrance-preset={resolvedEntrance}
					aria-label="Sidebar"
					className={cn("enten-sidebar", SIDEBAR_ROOT, className)}
					{...plateEnter}>
					<div className={PLATE} aria-hidden />
					<div className={WASHI} aria-hidden />
					<EntranceOverlay />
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

						<m.div className={cn("mb-5", collapsed && "flex justify-center")} {...modeEnter}>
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

						<div className={cn("mt-5 w-full", collapsed && "flex flex-col items-center")}>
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
				flyout={collapsed ? rail.flyout : null}
				onLeave={(): void => rail.closeFlyout(80)}
			/>
		</EntranceContext.Provider>
	);
}
