import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { GROUP_CLOSE, GROUP_OPEN } from "../utils/motion.ts";
import { childGroupId, rowsAfter, setShift } from "../utils/navTree.ts";
import { useNavGlide } from "../utils/navGlide.ts";
import SidebarChildItem from "./SidebarChildItem.tsx";
import SidebarNavTree from "./SidebarNavTree.tsx";

import type { KeyboardEvent, ReactNode } from "react";
import type { SidebarChildDef } from "@/types/nav.ts";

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

/**
 * A parent's child rows with the tree connector. They slide out from under the parent row while every row
 * below slides with them; translate and opacity only (D-62), and a reversal carries on from where it is.
 *
 * The space is taken at once and the rows are shifted back over it, then let go. Closing is the same in
 * reverse, and the space is given back in the commit that clears the shifts, so nothing snaps.
 *
 * Trap: list `pt-1` must stay in step with `CHILD_ROW.top` in `navTree.ts` (tree geometry derives from that).
 * ponytail: the rows below take one shift, so two groups moving in the same quarter second would share it.
 *
 * @example
 * ```tsx
 * <SidebarChildGroup parentId="library" label="Library" kids={item.children} open focusId={focusId} {...rail} />
 * ```
 */
export default function SidebarChildGroup(props: SidebarChildGroupProps): ReactNode {
	// Props
	const { parentId, label, open, focusId, activeChildId, kids, setFocusId, setItemRef, onItemKey } = props;

	// Refs
	const slotRef = useRef<HTMLDivElement>(null);
	const rowsRef = useRef<HTMLDivElement>(null);
	const wasOpen = useRef<boolean>(open);

	// State
	const [mounted, setMounted] = useState<boolean>(open);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const repaintMarker = useNavGlide();
	const shift = useMotionValue<number>(0);

	// Constants
	if (open && !mounted) setMounted(true);
	const activeIndex = kids.findIndex((child) => child.id === activeChildId);

	// Functions
	function slide(opening: boolean): (() => void) | undefined {
		const slot = slotRef.current;
		const rows = rowsRef.current;
		if (!slot || !rows || wasOpen.current === opening) return;
		const fresh = !wasOpen.current && shift.get() === 0;
		wasOpen.current = opening;
		const height = slot.offsetHeight;
		const moving = [rows, ...rowsAfter(slot, slot.closest("[data-nav-root]"))];

		function apply(y: number): void {
			for (const el of moving) setShift(el, y);
			if (rows) rows.style.opacity = String(1 + y / height);
			repaintMarker();
		}

		const unsub = shift.on("change", apply);
		if (opening && fresh) shift.set(-height);
		if (reduce) {
			// Not a zero-length `animate`: that one lands a frame later and cannot be stopped, so a quick second toggle got the first one's end state.
			shift.set(opening ? 0 : -height);
			if (!opening) setMounted(false);
			return unsub;
		}
		const controls = animate(shift, opening ? 0 : -height, {
			...(opening ? GROUP_OPEN : GROUP_CLOSE),
			onComplete: (): void => (opening ? undefined : setMounted(false)),
		});
		return (): void => {
			unsub();
			controls.stop();
		};
	}

	function release(): (() => void) | undefined {
		if (!mounted) return;
		const slot = slotRef.current;
		const after = slot ? rowsAfter(slot, slot.closest("[data-nav-root]")) : [];
		return (): void => {
			for (const el of after) setShift(el, 0);
			shift.jump(0);
		};
	}

	// Effects
	useLayoutEffect(release, [mounted, shift]);
	const onOpenChange = useEffectEvent(slide);
	useLayoutEffect(() => onOpenChange(open), [open]);

	if (!mounted) return null;

	return (
		<div ref={slotRef} inert={!open} id={childGroupId(parentId)} className="relative overflow-hidden">
			<div ref={rowsRef}>
				<SidebarNavTree ids={kids.map((child) => child.id)} activeIndex={activeIndex} reduce={reduce} />
				<ul aria-label={label} className="flex flex-col gap-0.5 pt-1">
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
			</div>
		</div>
	);
}
