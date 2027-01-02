import { CollapseMotionContext, useCollapseProgress, useCollapseShell } from "@/components/ui/sidebar/utils/useCollapseMotion.ts";
import { COLLAPSED_WIDTH, EXPANDED_WIDTH } from "@/components/ui/sidebar/utils/collapse.ts";
import { m, useMotionValue, useTransform } from "motion/react";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { useReaderStore } from "@/stores/readerStore.ts";
import Ambient from "@/components/ui/Ambient/Ambient.tsx";
import { Activity, useMemo, type ReactNode, type RefObject } from "react";
import { useMatch } from "react-router";

import type { CollapsePreset } from "@/components/ui/sidebar/utils/collapse.ts";
import type { CollapseMotion } from "../utils/types.ts";
import type { Mode } from "@/types/common.ts";

type ShellFrameProps = {
	mode: Mode;
	tide: ReactNode;
	sidebar: ReactNode;
	overlays: ReactNode;
	children: ReactNode;
	motion: CollapseMotion;
	preset: CollapsePreset;
	forceCollapsed: boolean;
	mainRef: RefObject<HTMLElement | null>;
};

/**
 * The shell's moving parts: the sidebar slot, the main column and the width they share.
 *
 * Only this component and the sidebar know whether the panel is open. The slots arrive as ready-made elements,
 * so a toggle re-renders neither the provider above nor the page inside.
 *
 * Trap: `Ambient` slides with the column but never changes size. Its large blurs and full-screen noise have to be
 * drawn again at every new width, so inside the column they cost the GPU a full repaint on each frame of a toggle.
 * The page itself does follow the live width (a fixed width overflows the window while the sidebar is open).
 *
 * Trap: `Ambient` reaches past the window while the sidebar is open, so the shell is `overflow-clip`. With `overflow-hidden` it can still be
 * scrolled by `focus()` or `scrollIntoView()`, and then the whole app moves to the left with a black strip beside it.
 *
 * @example
 * ```tsx
 * <ShellFrame mode={mode} motion="animate" preset={preset} mainRef={mainRef} forceCollapsed={false} sidebar={sidebar} tide={tide} overlays={overlays}>
 *   <PageTransition />
 * </ShellFrame>
 * ```
 */
export default function ShellFrame(props: ShellFrameProps): ReactNode {
	// Props
	const { mode, tide, sidebar, overlays, children, motion, preset, forceCollapsed, mainRef } = props;

	// Hooks
	const storeCollapsed = useSidebarStore((s) => s.collapsed);
	/** The player covers all of it (M18). What moves back here would cost the video its time. */
	const watching = useMatch("/Watch/*") !== null;
	/** The reader has the sidebar at its side, collapsed (F8). In full screen it has the window alone. */
	const reading = useMatch("/Read/*") !== null;
	const opened = useReaderStore((s) => s.sidebar);
	const alone = useReaderStore((s) => s.fullscreen) && reading;
	const aside = watching || alone ? "hidden" : "visible";
	const collapsed = forceCollapsed || (reading ? !opened : storeCollapsed);
	const width = useMotionValue<number>(collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
	const progress = useCollapseProgress(width);
	const mainWidth = useTransform(width, (sidebarWidth) => `calc(100% - ${sidebarWidth}px)`);

	// Constants
	const instant = motion === "instant";
	const column = alone ? { x: 0, width: "100%" } : { x: width, width: mainWidth };

	// Dependant Hooks
	useCollapseShell({ width, collapsed, instant, preset });

	// Memoized Constants
	const collapse = useMemo(() => ({ width, progress, collapsed, instant, preset }), [width, progress, collapsed, instant, preset]);

	return (
		<CollapseMotionContext.Provider value={collapse}>
			<div
				data-enten-shell
				data-mode={mode}
				data-motion={motion}
				data-collapsed={collapsed || undefined}
				className="group/shell relative h-svh w-full overflow-clip bg-background text-foreground"
			>
				<div className="absolute inset-y-0 left-0 z-20">
					<Activity mode={aside}>{sidebar}</Activity>
				</div>
				<m.div style={{ x: width, width: `calc(100% - ${String(COLLAPSED_WIDTH)}px)` }} className="pointer-events-none absolute inset-y-0 left-0 z-0">
					<Activity mode={reading ? "hidden" : aside}>
						<Ambient />
					</Activity>
				</m.div>
				<m.div style={column} className="absolute inset-y-0 left-0 z-0 min-h-0 overflow-hidden">
					{/* The scroll padding leaves room for the focus ring of what Tab scrolls into view. */}
					<main ref={mainRef} id="enten-main" className="relative z-10 h-full min-h-0 scroll-py-2 overflow-x-hidden overflow-y-auto bg-transparent">
						{children}
					</main>
				</m.div>
				<m.div style={column} className="pointer-events-none absolute inset-y-0 left-0 z-30 overflow-hidden">
					<Activity mode={aside}>{tide}</Activity>
				</m.div>
				<div className="pointer-events-none absolute inset-0 z-40">{overlays}</div>
			</div>
		</CollapseMotionContext.Provider>
	);
}
