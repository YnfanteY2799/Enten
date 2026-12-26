import useShelfKeys from "../utils/useShelfKeys.ts";
import { useReducedMotion } from "motion/react";
import { usePointed } from "../utils/pointed.ts";
import ShelfCard from "./ShelfCard.tsx";

import type { ShelfLook } from "./ShelfFace.tsx";
import type { LibraryLayout } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type ShelfGridProps = {
	items: ReadonlyArray<LibraryItem>;
	look: ShelfLook;
	layout: LibraryLayout;
	badge: boolean;
	edits: LibraryEdits;
	/** What the list is, for screen readers. */
	label: string;
};

/** Cards glide to their new place up to this many: measuring more of them costs more than it shows. */
const MOST_GLIDING = 80;

/** Columns by what a card needs, so a wide window gets more of them and not larger ones. */
const COVERS = "gap-x-5 gap-y-7 grid-cols-[repeat(auto-fill,minmax(min(11.5rem,30%),1fr))]";

export const GRID: Record<ShelfLook, string> = {
	rc18: COVERS,
	book: COVERS,
	poster: COVERS,
	spine: "gap-x-3 gap-y-7 grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))]",
	banner: "gap-5 grid-cols-[repeat(auto-fill,minmax(min(26rem,100%),1fr))]",
	info: "gap-4 grid-cols-[repeat(auto-fill,minmax(min(21rem,100%),1fr))]",
	minimal: "gap-x-6 gap-y-7 grid-cols-[repeat(auto-fill,minmax(min(12rem,44%),1fr))]",
};

const COVERS_SMALL = "gap-3 grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]";

const COMPACT: Record<ShelfLook, string> = {
	rc18: COVERS_SMALL,
	book: COVERS_SMALL,
	poster: COVERS_SMALL,
	spine: "gap-x-2 gap-y-5 grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))]",
	banner: "gap-3 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]",
	info: "gap-3 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]",
	minimal: "gap-x-5 gap-y-5 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]",
};

/**
 * The shelf: every series in the chosen card style and layout. One tab stop, then the arrows.
 *
 * @example
 * ```tsx
 * <ShelfGrid items={items} look="poster" layout="grid" badge edits={edits} label="Watching" />
 * ```
 */
export default function ShelfGrid({ items, look, layout, badge, edits, label }: ShelfGridProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const point = usePointed((state) => state.point);
	const { ref, stop, onKeyDown, onStop } = useShelfKeys(items.length);

	// Constants
	const glides = !reduce && items.length <= MOST_GLIDING;
	const shape = layout === "list" ? "rounded-[20px] border border-border/70 bg-card/60 px-4 py-1" : `grid ${layout === "compact" ? COMPACT[look] : GRID[look]}`;

	return (
		<ul ref={ref} aria-label={label} data-flow-grid={layout} data-style={look} onKeyDown={onKeyDown} className={`m-0 list-none p-0 ${shape}`}>
			{items.map((item, index) => (
				<ShelfCard
					key={item.seriesId}
					item={item}
					look={look}
					index={index}
					badge={badge}
					edits={edits}
					layout={layout}
					glides={glides}
					onStop={onStop}
					onPoint={point}
					tabbable={index === stop}
				/>
			))}
		</ul>
	);
}
