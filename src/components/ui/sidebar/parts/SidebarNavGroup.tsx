import { HASHIRA_BAR, HASHIRA_DROP, HASHIRA_DROP_LAG, HASHIRA_WASH, NAV_GOO, NAV_GROUP } from "../utils/chrome.ts";
import { m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode, type KeyboardEvent } from "react";
import { isShellSettling, onShellSettled } from "../utils/shellSettling.ts";
import { useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { DURATION, EASE_IN_OUT } from "../utils/motion.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SidebarItem from "./SidebarItem.tsx";
import GooFilter from "./GooFilter.tsx";

import type { SidebarItemDef } from "../utils/types.ts";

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
 * active pill stays light. The left bar and droplet hide on the collapsed rail
 * so the icon stays visually centered in the tile.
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
	const barOpacity = useTransform(progress, [0, 0.45, 0.7], [0, 0, 1]);
	const washOpacity = useTransform(progress, [0, 0.45, 0.7], [0, 0, 1]);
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
			if (isShellSettling()) return;
			const root = groupRef.current;
			if (!root || index < 0) return;
			const el = root.querySelector(`#enten-nav-${activeId}`);
			if (!(el instanceof HTMLElement)) return;
			const p = progress.get();
			const icon = el.querySelector("span.relative.grid.size-5, span.relative.grid");
			if (p < 0.55 && icon instanceof HTMLElement) {
				const ir = icon.getBoundingClientRect();
				const rr = root.getBoundingClientRect();
				const size = 40;
				washX.set(ir.left - rr.left + ir.width / 2 - size / 2);
				washY.set(ir.top - rr.top + ir.height / 2 - size / 2);
				washW.set(size);
				washH.set(size);
				return;
			}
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
		const unsubSettled = onShellSettled(apply);
		return (): void => {
			unsubWidth();
			unsubProgress();
			unsubSettled();
			if (frame !== 0) cancelAnimationFrame(frame);
		};
	}

	// Effects
	useEffect(measureWash, [width, progress, activeId, index, washX, washY, washW, washH]);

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
