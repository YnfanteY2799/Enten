import { CHILD_WASH, HASHIRA_BAR, HASHIRA_DROP, HASHIRA_DROP_LAG, HASHIRA_WASH, NAV_GOO, NAV_GROUP } from "../utils/chrome.ts";
import { m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode, type KeyboardEvent, type RefObject } from "react";
import { useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { DURATION, EASE_IN_OUT } from "../utils/motion.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SidebarNavEntry from "./SidebarNavEntry.tsx";
import { CHILD_WASH_INSET, offsetWithin } from "../utils/navTree.ts";
import GooFilter from "./GooFilter.tsx";

import type { SidebarItemDef } from "../utils/utils.ts";

type SidebarNavGroupProps = {
	name: string;
	/** Smaller rows (RC-12 `small`): the `more` group and Connections. */
	dense?: boolean;
	gooId: string;
	focusId: string;
	activeId: string;
	activeChildId?: string;
	openIds: ReadonlyArray<string>;
	onOpenChange: (id: string, open: boolean) => void;
	collapsed: boolean;
	indexOffset?: number;
	closeFlyout: () => void;
	group: Array<SidebarItemDef>;
	setFocusId: (id: string) => void;
	onHoverOpen: (id: string) => void;
	hashiraEnter: Record<string, unknown>;
	openFlyout: (id: string, immediate?: boolean) => void;
	setItemRef: (id: string, el: HTMLAnchorElement | null) => void;
	itemRefs: RefObject<Map<string, HTMLAnchorElement>>;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

/**
 * One nav section (main, more or connections) with the hashira marker and goo trail.
 *
 * Trap: goo is applied only to the small ink droplet, never the wash, so the
 * active pill stays light. Wash opacity follows collapse progress (rail uses the
 * item tile instead). Measure the active row live during the spring — freezing
 * until settle left the pill on the old tile size. With an open child group the wash
 * moves onto the active child while the bar and drop stay on the parent row.
 *
 * @example
 * ```tsx
 * <SidebarNavGroup group={main} name="main" activeId={activeId} {...rail} />
 * ```
 */
export default function SidebarNavGroup(props: SidebarNavGroupProps): ReactNode {
	// Props
	const {
		indexOffset = 0,
		dense = false,
		hashiraEnter,
		onHoverOpen,
		closeFlyout,
		setItemRef,
		itemRefs,
		openFlyout,
		setFocusId,
		onItemKey,
		collapsed,
		activeId,
		activeChildId,
		openIds,
		onOpenChange,
		focusId,
		gooId,
		group,
		name,
	} = props;

	// Refs
	const rootRef = useRef<HTMLDivElement>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const { width, progress } = useCollapseMotion();
	// Fade in once the rail is clearly opening — waiting past ~0.45 left the wash
	// invisible for most of the spring, then popping in after settle.
	const barOpacity = useTransform(progress, [0, 0.18, 0.42], [0, 0, 1]);
	const washOpacity = useTransform(progress, [0, 0.18, 0.42], [0, 0, 1]);
	const washX = useMotionValue<number>(0);
	const washY = useMotionValue<number>(0);
	const washW = useMotionValue<number>(0);
	const washH = useMotionValue<number>(0);
	const barY = useMotionValue<number>(0);

	// Constants
	const index = group.findIndex((item) => item.id === activeId);
	const childShown =
		activeChildId !== undefined && !collapsed && openIds.includes(activeId) && group[index]?.children?.some((child) => child.id === activeChildId) === true;
	const washId = childShown && activeChildId !== undefined ? activeChildId : activeId;
	const filterId = `enten-goo-nav-${name}-${gooId}`;

	// Functions
	function measureWash(): (() => void) | undefined {
		function apply(): void {
			const parent = index < 0 ? undefined : itemRefs.current.get(activeId);
			if (!parent) return;
			const el = itemRefs.current.get(washId) ?? parent;
			const at = offsetWithin(el, rootRef.current);
			// Track the active row live — `collapsed` flips immediately, so offset*
			// already matches tile vs full row. Skipping while settling left the
			// wash stuck on the rail tile until the spring finished.
			// On a child row the pill starts after the tree connector instead of covering it.
			const inset = el === parent ? 0 : CHILD_WASH_INSET;
			barY.set(offsetWithin(parent, rootRef.current).y);
			washX.set(at.x + inset);
			washY.set(at.y);
			washW.set(el.offsetWidth - inset);
			washH.set(el.offsetHeight);
		}
		apply();
		let frame = 0;
		function schedule(): void {
			if (frame !== 0) return;
			frame = requestAnimationFrame((): void => {
				frame = 0;
				apply();
			});
		}
		const unsubWidth = width.on("change", schedule);
		const unsubProgress = progress.on("change", schedule);
		// Child groups open by animating height, which moves every row below them.
		const resize = new ResizeObserver(schedule);
		if (rootRef.current) resize.observe(rootRef.current);
		return (): void => {
			unsubWidth();
			unsubProgress();
			resize.disconnect();
			if (frame !== 0) cancelAnimationFrame(frame);
		};
	}

	// Effects
	useEffect(measureWash, [width, progress, activeId, washId, index, itemRefs, washX, washY, washW, washH, barY]);

	return (
		<div ref={rootRef} className={NAV_GROUP}>
			{!reduce && <GooFilter id={filterId} blur={3.5} />}
			{index >= 0 && (
				<m.div className="pointer-events-none absolute inset-0 z-0" aria-hidden {...hashiraEnter}>
					<div className={NAV_GOO} style={reduce ? undefined : { filter: `url(#${filterId})` }}>
						{!reduce && (
							<m.span
								initial={false}
								className={cn(HASHIRA_DROP_LAG, dense && "top-4")}
								style={{ y: barY, opacity: barOpacity }}
								transition={{ duration: DURATION.gooLag, ease: EASE_IN_OUT }}
							/>
						)}
						<m.span initial={false} style={{ y: barY, opacity: barOpacity }} className={cn(HASHIRA_DROP, dense && "top-4")} />
					</div>
					<m.span
						initial={false}
						className={childShown ? CHILD_WASH : HASHIRA_WASH}
						style={{ x: washX, y: washY, width: washW, height: washH, opacity: washOpacity }}
						transition={reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_IN_OUT }}
					/>
					<m.span initial={false} style={{ y: barY, opacity: barOpacity }} className={cn(HASHIRA_BAR, dense && "top-2")} />
				</m.div>
			)}
			{group.map((item, i) => (
				<SidebarNavEntry
					item={item}
					key={item.id}
					dense={dense}
					focusId={focusId}
					collapsed={collapsed}
					onItemKey={onItemKey}
					openFlyout={openFlyout}
					setFocusId={setFocusId}
					setItemRef={setItemRef}
					closeFlyout={closeFlyout}
					onHoverOpen={onHoverOpen}
					onOpenChange={onOpenChange}
					activeChildId={activeChildId}
					enterIndex={indexOffset + i}
					active={activeId === item.id}
					open={openIds.includes(item.id)}
				/>
			))}
		</div>
	);
}
