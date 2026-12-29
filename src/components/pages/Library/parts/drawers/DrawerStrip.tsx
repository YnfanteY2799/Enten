import { DRAWER_KEYS, emptied, isDrawerSet, type DrawerKey, type ShelfFilter } from "../../utils/filter.ts";
import { MOTION_EASE_EXIT, MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import FollowHeight from "@/components/pages/Search/parts/FollowHeight.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { countLeft } from "../../utils/counts.ts";
import { bringUp } from "../../utils/bringUp.ts";
import { useMemo, useRef, useState, type ReactNode } from "react";
import DrawerPill from "./DrawerPill.tsx";
import FindField from "../FindField.tsx";
import Tray from "./Tray.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

/** The choices make room and give it back: slow at both ends, because the tabs and the whole shelf move with them. */
const ROOM = { duration: 0.36, ease: MOTION_EASE_EXIT } as const;

type DrawerStripProps = {
	mode: Mode;
	/** What is on the open tab, whatever is filtered. */
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	/** What categories are called, by their id. */
	names: ReadonlyMap<string, string>;
	onChange: (next: Partial<ShelfFilter>) => void;
};

/**
 * The filter (D-80, D-82): *find*, then a pill for each thing to look by. One that is set says to what. A press opens its choices in a card
 * under the pills, which follows the height of what is in it, so the tabs and the shelf move with it. The strip goes to the top of the window
 * then, so that the shelf is in sight. Esc closes it.
 *
 * Why it keeps which one is open itself: the shelf has nothing to do with it, and drawing a large one again held the first frame back.
 *
 * @example
 * ```tsx
 * <DrawerStrip mode="anime" items={items} filter={filter} names={names} onChange={change} />
 * ```
 */
export default function DrawerStrip({ mode, items, filter, names, onChange }: DrawerStripProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);
	/** The one that was open before, for the side the next one comes from. */
	const lastRef = useRef<DrawerKey | null>(null);

	// State
	const [open, setOpen] = useState<DrawerKey | null>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Memoized Constants
	const left = useMemo(() => countLeft(items, filter), [items, filter]);

	// Constants
	const last = lastRef.current;
	const side = open && last ? Math.sign(DRAWER_KEYS.indexOf(open) - DRAWER_KEYS.indexOf(last)) : 0;

	// Functions
	function show(drawer: DrawerKey | null): void {
		lastRef.current = open;
		setOpen(drawer);
		if (open === null && drawer !== null && rootRef.current) bringUp(rootRef.current, reduce ? { duration: 0 } : ROOM);
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Esc closes the choices from any control in them.
		<div
			ref={rootRef}
			data-drawers
			onKeyDown={(event): void => {
				if (event.key !== "Escape" || open === null || event.defaultPrevented) return;
				event.preventDefault();
				rootRef.current?.querySelector<HTMLElement>(`[data-drawer="${open}"]`)?.focus();
				show(null);
			}}
		>
			<FindField value={filter.query} onChange={(query): void => onChange({ query })} className="w-full" />
			<div className="mt-2.5 flex flex-wrap items-center gap-1.5">
				{/* Books say nothing of the kind. */}
				{DRAWER_KEYS.filter((drawer) => drawer !== "file" || mode === "anime").map((drawer) => (
					<DrawerPill
						key={drawer}
						mode={mode}
						drawer={drawer}
						names={names}
						filter={filter}
						open={drawer === open}
						set={isDrawerSet(filter, drawer)}
						onClear={(): void => onChange(emptied(drawer))}
						onPress={(): void => show(drawer === open ? null : drawer)}
					/>
				))}
			</div>
			<AnimatePresence initial={false}>
				{open && (
					<FollowHeight key="tray" transition={ROOM}>
						{/* The gap is in it, so it folds too. */}
						<div className="pt-3">
							<div className="max-h-[55vh] overflow-x-hidden overflow-y-auto rounded-[20px] border border-border/70 bg-card">
								<m.div
									key={open}
									data-tray={open}
									animate={{ opacity: 1, x: 0 }}
									initial={reduce ? false : { opacity: 0, x: side * 28 }}
									transition={{ duration: 0.28, ease: MOTION_EASE_OUT }}
									className="grid grid-cols-12 content-start gap-x-10 gap-y-5 p-5 max-md:*:col-span-12"
								>
									<Tray drawer={open} mode={mode} items={items} filter={filter} names={names} left={left} onChange={onChange} />
								</m.div>
							</div>
						</div>
					</FollowHeight>
				)}
			</AnimatePresence>
		</div>
	);
}
