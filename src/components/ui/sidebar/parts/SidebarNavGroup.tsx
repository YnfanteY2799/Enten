import { HASHIRA_BAR, HASHIRA_DROP, HASHIRA_DROP_LAG, HASHIRA_WASH, NAV_GOO, NAV_GROUP } from "../utils/chrome.ts";
import { DURATION, EASE_IN_OUT } from "../utils/motion.ts";
import { m, useReducedMotion } from "motion/react";
import SidebarItem from "./SidebarItem.tsx";
import GooFilter from "./GooFilter.tsx";

import type { SidebarItemDef } from "../utils/types.ts";
import type { ReactNode, KeyboardEvent } from "react";

const ITEM_STEP = 46;

export type SidebarNavGroupProps = {
	group: Array<SidebarItemDef>;
	name: string;
	indexOffset?: number;
	activeId: string;
	collapsed: boolean;
	focusId: string;
	gooId: string;
	hashiraEnter: Record<string, unknown>;
	setItemRef: (id: string, el: HTMLButtonElement | null) => void;
	onNavigate: (id: string) => void;
	onHoverOpen: (id: string) => void;
	closeFlyout: () => void;
	openFlyout: (id: string, immediate?: boolean) => void;
	setFocusId: (id: string) => void;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLButtonElement>) => void;
};

/**
 * One nav section (main or connections) with the hashira marker and goo trail.
 *
 * Trap: goo is applied only to the small ink droplet, never the wash, so the
 * active pill stays light.
 *
 * @example
 * ```tsx
 * <SidebarNavGroup group={main} name="main" activeId={activeId} {...rail} />
 * ```
 */
export default function SidebarNavGroup(props: SidebarNavGroupProps): ReactNode {
	// Props
	const {
		group,
		name,
		indexOffset = 0,
		activeId,
		collapsed,
		focusId,
		gooId,
		hashiraEnter,
		setItemRef,
		onNavigate,
		onHoverOpen,
		closeFlyout,
		openFlyout,
		setFocusId,
		onItemKey,
	} = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const index = group.findIndex((item) => item.id === activeId);
	const filterId = `enten-goo-nav-${name}-${gooId}`;
	const y = index >= 0 ? index * ITEM_STEP : 0;

	return (
		<div className={NAV_GROUP}>
			{!reduce && <GooFilter id={filterId} blur={3.5} />}
			{index >= 0 && (
				<m.div className="pointer-events-none absolute inset-0 z-0" aria-hidden {...hashiraEnter}>
					{/* Goo only on the small ink droplet, not the wash — keeps the pill light. */}
					<div className={NAV_GOO} style={reduce ? undefined : { filter: `url(#${filterId})` }}>
						{!reduce && (
							<m.span
								initial={false}
								animate={{ y }}
								className={HASHIRA_DROP_LAG}
								transition={{ duration: DURATION.gooLag, ease: EASE_IN_OUT }}
							/>
						)}
						<m.span
							initial={false}
							animate={{ y }}
							className={HASHIRA_DROP}
							transition={reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_IN_OUT }}
						/>
					</div>
					<m.span
						initial={false}
						animate={{ y }}
						className={HASHIRA_WASH}
						transition={reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_IN_OUT }}
					/>
					<m.span
						initial={false}
						animate={{ y }}
						className={HASHIRA_BAR}
						transition={reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_IN_OUT }}
					/>
				</m.div>
			)}
			{group.map((item, i) => (
				<SidebarItem
					item={item}
					key={item.id}
					active={activeId === item.id}
					collapsed={collapsed}
					enterIndex={indexOffset + i}
					buttonRef={(el: HTMLButtonElement | null): void => setItemRef(item.id, el)}
					tabIndex={focusId === item.id ? 0 : -1}
					onSelect={(): void => onNavigate(item.id)}
					onOpenFlyout={(): void => onHoverOpen(item.id)}
					onCloseFlyout={(): void => closeFlyout()}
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
