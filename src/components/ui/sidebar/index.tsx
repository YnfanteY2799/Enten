import { useCollapseMotion, useCompactAttribute, useRailLength } from "./utils/useCollapseMotion.ts";
import useSeason from "@/components/ui/animated/backgrounds/seasonal/utils/useSeason.ts";
import { PLATE, READ, SIDEBAR_ROOT, SIDEBAR_UI, WASHI } from "./utils/chrome.ts";
import { useReducedMotion, useInView, m } from "motion/react";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { EntranceContext, makeEnterProps } from "./utils/entrance.ts";
import { EXPANDED_WIDTH } from "./utils/collapse.ts";
import useSidebarEntrance from "./utils/useSidebarEntrance.ts";
import { lazy, Suspense, useId, useRef, useState, type ReactNode } from "react";
import EntranceOverlay from "./parts/EntranceOverlay.tsx";
import SidebarSections from "./parts/SidebarSections.tsx";
import { EMPTY_SIDEBAR_DATA } from "./utils/utils.ts";
import SidebarFooter from "./parts/SidebarFooter.tsx";
import SidebarHeader from "./parts/SidebarHeader.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useAppPalette from "@/utils/hooks/useAppPalette.ts";
import useRailFlyout from "./utils/useRailFlyout.ts";
import SidebarScene from "./parts/SidebarScene.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ModeSwitch from "./parts/ModeSwitch.tsx";

import type { SidebarProps } from "./utils/sidebar-types.ts";

/** Flyouts only open on the collapsed rail, so their card and bodies are a separate chunk. */
const RailFlyout = lazy(() => import("./parts/RailFlyout.tsx"));

const NO_OPEN: ReadonlyArray<string> = [];

function keepClosed(): void {}

/**
 * Enten app sidebar: expanded list or collapsed interactive rail, with a
 * palette scene (or calendar) canvas behind a frosted readability layer.
 *
 * Trap: ⌘/Ctrl+B and the pointer toggle share the same preset-matched
 * choreography (width + staggered labels) driven by a shared motion value so
 * the main column stays in sync. Reduced motion stays instant.
 *
 * Tooltips: the icon-only controls (mode switch in the rail, settings, theme,
 * palette in the rail) share one `Tooltip.Provider` placed on the
 * right with the same 10px gap the rail flyouts use. Rail nav items open a
 * flyout instead, expanded rows show their label, and the collapse toggle says itself, so none of them gets a tooltip.
 * Nest no second provider under this one.
 *
 * The bell's notifications panel and the lock screen live in `components/session`
 * and are mounted by the shell beside the sidebar. Lock state comes from `lock_*`
 * IPC via `stores/sessionStore.ts`; notices stay placeholder until that screen lands.
 *
 * @example
 * ```tsx
 * <Sidebar items={resolveNav(nav, data, t)} activeId="library" mode={mode} onModeChange={setMode} onCollapsedChange={setCollapsed} />
 * ```
 */
export default function Sidebar(props: SidebarProps): ReactNode {
	// Props
	const {
		data = EMPTY_SIDEBAR_DATA,
		hemisphere = "north",
		onCollapsedChange,
		entrance = "auto",
		theme = "light",
		scene = "auto",
		onThemeChange,
		onOpenPalette,
		onModeChange,
		activeId,
		activeChildId,
		openIds = NO_OPEN,
		onOpenChange = keepClosed,
		items,
		mode,
		hour,
	} = props;

	// Refs
	const rootRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLElement>(null);

	// State
	const [flyoutMounted, setFlyoutMounted] = useState<boolean>(false);

	// Hooks
	const inView = useInView(rootRef, { once: true, amount: 0.15 });
	const { width, collapsed, instant: widthInstant } = useCollapseMotion();
	// Two pills of 2rem plus padding on the rail, one 2rem row plus 4px either side when expanded.
	const modeHeight = useRailLength("4.5rem", "2.5rem");
	useCompactAttribute(panelRef);
	const reduce = Boolean(useReducedMotion());
	const palette = useAppPalette();
	const t = useT();
	const rawId = useId();

	const { entranceDone, entranceEnabled, entranceValue, resolvedEntrance, entrancePhase } = useSidebarEntrance({ entrance, palette, reduce, inView });

	// Constants
	const gooId = rawId.replace(/:/g, "");

	// Dependant Hooks
	const season = useSeason(new Date(), hemisphere, scene, palette);
	const rail = useRailFlyout({ items, width, collapsed, reduce, activeId, activeChildId, openIds, onOpenChange });

	// Constants (derived)
	// ponytail: start loading the flyout chunk when the rail starts collapsing; the width spring covers the fetch.
	if (collapsed && !flyoutMounted) setFlyoutMounted(true);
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
			<Tooltip.Provider delay={200} side="right" align="center" sideOffset={10} preset="snappy">
				<m.div ref={rootRef} style={{ width }} className="enten-sidebar-host relative h-full min-w-0 shrink-0 overflow-hidden">
					<m.aside
						ref={panelRef}
						data-hour={typeof hour === "number" ? hour.toFixed(2) : undefined}
						className={cn("enten-sidebar", SIDEBAR_ROOT)}
						data-motion={widthInstant ? "instant" : "animate"}
						data-entrance-preset={resolvedEntrance}
						style={{ width: EXPANDED_WIDTH }}
						data-scene={season?.id ?? "off"}
						data-entrance={entrancePhase}
						aria-label={t("sidebar.aria")}
						{...plateEnter}
					>
						<div className={PLATE} data-enten-glass="plate" aria-hidden />
						<div className={WASHI} aria-hidden />
						<EntranceOverlay />
						<SidebarScene ready={entranceDone || !entranceEnabled} hemisphere={hemisphere} season={season} reduce={reduce} hour={hour} />
						<div className={READ} data-enten-glass="read" aria-hidden />
						<div className={SIDEBAR_UI}>
							<SidebarHeader onToggle={(): void => onCollapsedChange(!collapsed)} headerEnter={headerEnter} collapsed={collapsed} reduce={reduce} mode={mode} />

							<m.div className="mb-3 shrink-0" style={{ height: modeHeight }} {...modeEnter}>
								<ModeSwitch mode={mode} onModeChange={onModeChange} />
							</m.div>

							<SidebarSections
								rail={rail}
								items={items}
								gooId={gooId}
								scene={season?.id ?? null}
								openIds={openIds}
								activeId={activeId}
								collapsed={collapsed}
								onOpenChange={onOpenChange}
								hashiraEnter={hashiraEnter}
								activeChildId={activeChildId}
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
								backgroundOn={sceneOn}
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

				{flyoutMounted && (
					<Suspense fallback={null}>
						<RailFlyout
							data={data}
							items={items}
							season={season}
							onEnter={rail.cancelTimers}
							instant={rail.flyoutInstant}
							onReturn={rail.returnToTile}
							activeChildId={activeChildId}
							flyout={rail.flyout}
							onPick={(): void => rail.closeFlyout(0)}
							onLeave={(): void => rail.closeFlyout(80)}
						/>
					</Suspense>
				)}
			</Tooltip.Provider>
		</EntranceContext.Provider>
	);
}
