import { DRAWER_KEYS, emptied, isDrawerSet, type DrawerKey, type ShelfFilter } from "../../utils/filter.ts";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { countLeft } from "../../utils/counts.ts";
import { useMemo, useRef, type ReactNode } from "react";
import DrawerPill from "./DrawerPill.tsx";
import FindField from "../FindField.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Tray from "./Tray.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type DrawerStripProps = {
	mode: Mode;
	/** What is on the open tab, whatever is filtered. */
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	onChange: (next: Partial<ShelfFilter>) => void;
	open: DrawerKey | null;
	onOpen: (drawer: DrawerKey | null) => void;
	/** At the top of the window, over the shelf: lower. */
	stuck: boolean;
};

/**
 * The filter (D-80, D-82): *find*, then a pill for each thing to look by. One that is set says to what. A press opens its choices in a card
 * under the pills. Esc closes it.
 *
 * @example
 * ```tsx
 * <DrawerStrip mode="anime" items={items} filter={filter} onChange={change} open={open} onOpen={setOpen} stuck={false} />
 * ```
 */
export default function DrawerStrip({ mode, items, filter, onChange, open, onOpen, stuck }: DrawerStripProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);
	/** The one that was open before, for the side the next one comes from. */
	const lastRef = useRef<DrawerKey | null>(open);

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
		onOpen(drawer);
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
			<div className={cn("flex flex-wrap items-center gap-1.5", stuck ? "mt-1.5" : "mt-4")}>
				<FindField value={filter.query} onChange={(query): void => onChange({ query })} className="mr-1.5 w-60 max-lg:mr-0 max-lg:w-full" />
				{DRAWER_KEYS.map((drawer) => (
					<DrawerPill
						key={drawer}
						mode={mode}
						drawer={drawer}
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
					<m.div
						key="tray"
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, transition: { duration: 0.1 } }}
						initial={reduce ? false : { opacity: 0, y: -8 }}
						transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
						className="mt-3 max-h-[55vh] overflow-x-hidden overflow-y-auto rounded-[20px] border border-border/70 bg-card"
					>
						<m.div
							key={open}
							data-tray={open}
							animate={{ opacity: 1, x: 0 }}
							initial={reduce ? false : { opacity: 0, x: side * 28 }}
							transition={{ duration: 0.28, ease: MOTION_EASE_OUT }}
							className="grid grid-cols-12 content-start gap-x-10 gap-y-5 p-5 max-md:*:col-span-12"
						>
							<Tray drawer={open} mode={mode} items={items} filter={filter} left={left} onChange={onChange} />
						</m.div>
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
