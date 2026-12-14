import { childGroupId } from "../utils/navTree.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_IN_OUT } from "../utils/motion.ts";
import SidebarChildItem from "./SidebarChildItem.tsx";
import SidebarNavTree from "./SidebarNavTree.tsx";

import type { KeyboardEvent, ReactNode } from "react";
import type { SidebarChildDef } from "../utils/utils.ts";

type SidebarChildGroupProps = {
	parentId: string;
	label: string;
	open: boolean;
	focusId: string;
	activeChildId?: string;
	kids: ReadonlyArray<SidebarChildDef>;
	setFocusId: (id: string) => void;
	setItemRef: (id: string, el: HTMLAnchorElement | null) => void;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

const OPEN = { duration: 0.26, ease: EASE_IN_OUT } as const;
const INSTANT = { duration: 0 } as const;

/**
 * A parent's child rows with the tree connector. Opens and closes with `scaleY`
 * from the top (no height tween), so layout stays compositor-friendly.
 *
 * Trap: list `pt-1` must stay in step with `CHILD_ROW.top` in `navTree.ts` (tree
 * geometry still derives from that). Rows below keep the slot until exit finishes,
 * then snap up — same trade as StartGuide.
 *
 * @example
 * ```tsx
 * <SidebarChildGroup parentId="library" label="Library" kids={item.children} open focusId={focusId} {...rail} />
 * ```
 */
export default function SidebarChildGroup(props: SidebarChildGroupProps): ReactNode {
	// Props
	const { parentId, label, open, focusId, activeChildId, kids, setFocusId, setItemRef, onItemKey } = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const activeIndex = kids.findIndex((child) => child.id === activeChildId);

	return (
		<AnimatePresence initial={false}>
			{open && (
				<m.div
					role="group"
					key="children"
					aria-label={label}
					id={childGroupId(parentId)}
					className="relative overflow-hidden"
					style={{ transformOrigin: "top" }}
					initial={{ scaleY: 0, opacity: 0 }}
					animate={{ scaleY: 1, opacity: 1 }}
					exit={{ scaleY: 0, opacity: 0 }}
					transition={reduce ? INSTANT : OPEN}
				>
					<SidebarNavTree ids={kids.map((child) => child.id)} activeIndex={activeIndex} reduce={reduce} />
					<ul className="flex flex-col gap-0.5 pt-1">
						{kids.map((child) => (
							<SidebarChildItem
								child={child}
								key={child.id}
								active={child.id === activeChildId}
								onKeyDown={onItemKey(child.id)}
								onFocus={(): void => setFocusId(child.id)}
								tabIndex={focusId === child.id ? 0 : -1}
								itemRef={(el: HTMLAnchorElement | null): void => setItemRef(child.id, el)}
							/>
						))}
					</ul>
				</m.div>
			)}
		</AnimatePresence>
	);
}
