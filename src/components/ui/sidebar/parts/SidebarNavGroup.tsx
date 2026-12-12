import { HASHIRA_BAR, HASHIRA_DROP, HASHIRA_DROP_LAG, HASHIRA_WASH, NAV_GOO, NAV_GROUP } from "../utils/chrome.ts";
import { m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode, type KeyboardEvent } from "react";
import { useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { DURATION, EASE_IN_OUT } from "../utils/motion.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SidebarItem from "./SidebarItem.tsx";
import GooFilter from "./GooFilter.tsx";

import type { SidebarItemDef } from "../utils/utils.ts";

export type SidebarNavGroupProps = {
	name: string;
	/** Smaller rows (RC-12 `small`): the `more` group and Connections. */
	dense?: boolean;
	gooId: string;
	focusId: string;
	activeId: string;
	collapsed: boolean;
	indexOffset?: number;
	closeFlyout: () => void;
	group: Array<SidebarItemDef>;
	onNavigate: (id: string) => void;
	setFocusId: (id: string) => void;
	onHoverOpen: (id: string) => void;
	hashiraEnter: Record<string, unknown>;
	openFlyout: (id: string, immediate?: boolean) => void;
	setItemRef: (id: string, el: HTMLButtonElement | null) => void;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLButtonElement>) => void;
};

/**
 * One nav section (main, more or connections) with the hashira marker and goo trail.
 *
 * Trap: goo is applied only to the small ink droplet, never the wash, so the
 * active pill stays light. Wash opacity follows collapse progress (rail uses the
 * item tile instead). Measure the active row live during the spring — freezing
 * until settle left the pill on the old tile size.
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
		onNavigate,
		openFlyout,
		setFocusId,
		onItemKey,
		collapsed,
		activeId,
		focusId,
		gooId,
		group,
		name,
	} = props;

	// Refs
	const groupRef = useRef<HTMLDivElement>(null);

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

	// Constants
	const index = group.findIndex((item) => item.id === activeId);
	const filterId = `enten-goo-nav-${name}-${gooId}`;

	// Functions
	function measureWash(): (() => void) | undefined {
		function apply(): void {
			const root = groupRef.current;
			if (!root || index < 0) return;
			const el = root.querySelector(`#enten-nav-${activeId}`);
			if (!(el instanceof HTMLElement)) return;
			// Track the active row live — `collapsed` flips immediately, so offset*
			// already matches tile vs full row. Skipping while settling left the
			// wash stuck on the rail tile until the spring finished.
			washX.set(el.offsetLeft);
			washY.set(el.offsetTop);
			washW.set(el.offsetWidth);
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
		return (): void => {
			unsubWidth();
			unsubProgress();
			if (frame !== 0) cancelAnimationFrame(frame);
		};
	}

	// Effects
	useEffect(measureWash, [width, progress, activeId, index, collapsed, washX, washY, washW, washH]);

	return (
		<div ref={groupRef} className={NAV_GROUP}>
			{!reduce && <GooFilter id={filterId} blur={3.5} />}
			{index >= 0 && (
				<m.div className="pointer-events-none absolute inset-0 z-0" aria-hidden {...hashiraEnter}>
					<div className={NAV_GOO} style={reduce ? undefined : { filter: `url(#${filterId})` }}>
						{!reduce && (
							<m.span
								initial={false}
								className={cn(HASHIRA_DROP_LAG, dense && "top-4")}
								style={{ y: washY, opacity: barOpacity }}
								transition={{ duration: DURATION.gooLag, ease: EASE_IN_OUT }}
							/>
						)}
						<m.span initial={false} style={{ y: washY, opacity: barOpacity }} className={cn(HASHIRA_DROP, dense && "top-4")} />
					</div>
					<m.span
						initial={false}
						className={HASHIRA_WASH}
						style={{ x: washX, y: washY, width: washW, height: washH, opacity: washOpacity }}
						transition={reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_IN_OUT }}
					/>
					<m.span initial={false} style={{ y: washY, opacity: barOpacity }} className={cn(HASHIRA_BAR, dense && "top-2")} />
				</m.div>
			)}
			{group.map((item, i) => (
				<SidebarItem
					item={item}
					key={item.id}
					dense={dense}
					collapsed={collapsed}
					enterIndex={indexOffset + i}
					active={activeId === item.id}
					tabIndex={focusId === item.id ? 0 : -1}
					onCloseFlyout={(): void => closeFlyout()}
					onSelect={(): void => onNavigate(item.id)}
					onOpenFlyout={(): void => onHoverOpen(item.id)}
					buttonRef={(el: HTMLButtonElement | null): void => setItemRef(item.id, el)}
					onFocus={(): void => {
						setFocusId(item.id);
						if (collapsed) openFlyout(item.id, true);
					}}
					onKeyDown={onItemKey(item.id)}
				/>
			))}
		</div>
	);
}
