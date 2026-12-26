import useShelfKeys from "../utils/useShelfKeys.ts";
import { useReducedMotion } from "motion/react";
import { usePointed } from "../utils/pointed.ts";
import ShelfCard from "./ShelfCard.tsx";

import type { LibraryCard, LibraryLayout, LibraryShow, LibrarySize } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type ShelfGridProps = {
	items: ReadonlyArray<LibraryItem>;
	look: LibraryCard;
	layout: LibraryLayout;
	/** For the grid. */
	size: LibrarySize;
	show: ReadonlyArray<LibraryShow>;
	badge: boolean;
	edits: LibraryEdits;
	/** What the list is, for screen readers. */
	label: string;
};

/** Cards glide to their new place up to this many: measuring more of them costs more than it shows. */
const MOST_GLIDING = 80;

const COVERS: Record<LibrarySize, string> = {
	small: "gap-x-4 gap-y-6 grid-cols-[repeat(auto-fill,minmax(min(8.5rem,30%),1fr))]",
	medium: "gap-x-5 gap-y-7 grid-cols-[repeat(auto-fill,minmax(min(11.5rem,30%),1fr))]",
	large: "gap-x-6 gap-y-8 grid-cols-[repeat(auto-fill,minmax(min(15.5rem,44%),1fr))]",
};

/** Columns by what a card needs, so a wide window gets more of them and not larger ones. */
const GRID: Record<LibraryCard, Record<LibrarySize, string>> = {
	book: COVERS,
	poster: COVERS,
	spine: {
		small: "gap-x-2.5 gap-y-6 [--spine:11rem] grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))]",
		medium: "gap-x-3 gap-y-7 [--spine:14.5rem] grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))]",
		large: "gap-x-3.5 gap-y-8 [--spine:18.5rem] grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))]",
	},
	banner: {
		small: "gap-4 grid-cols-[repeat(auto-fill,minmax(min(19rem,100%),1fr))]",
		medium: "gap-5 grid-cols-[repeat(auto-fill,minmax(min(26rem,100%),1fr))]",
		large: "gap-6 grid-cols-[repeat(auto-fill,minmax(min(36rem,100%),1fr))]",
	},
	info: {
		small: "gap-3 [--info-cover:4.5rem] grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))]",
		medium: "gap-4 [--info-cover:5.75rem] grid-cols-[repeat(auto-fill,minmax(min(21rem,100%),1fr))]",
		large: "gap-5 [--info-cover:8rem] grid-cols-[repeat(auto-fill,minmax(min(27rem,100%),1fr))]",
	},
	minimal: {
		small: "gap-x-5 gap-y-6 grid-cols-[repeat(auto-fill,minmax(min(9.5rem,44%),1fr))]",
		medium: "gap-x-6 gap-y-7 grid-cols-[repeat(auto-fill,minmax(min(12rem,44%),1fr))]",
		large: "gap-x-8 gap-y-8 grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))]",
	},
};

const COVERS_SMALL = "gap-3 grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]";

const COMPACT: Record<LibraryCard, string> = {
	book: COVERS_SMALL,
	poster: COVERS_SMALL,
	spine: "gap-x-2 gap-y-5 grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))]",
	banner: "gap-3 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]",
	info: "gap-3 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]",
	minimal: "gap-x-5 gap-y-5 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]",
};

export function gridClass(look: LibraryCard, layout: LibraryLayout, size: LibrarySize): string {
	if (layout === "list") return "rounded-[20px] border border-border/70 bg-card/60 px-4 py-1";
	return `grid ${layout === "compact" ? COMPACT[look] : GRID[look][size]}`;
}

/**
 * The shelf: every series in the chosen card style and layout. One tab stop, then the arrows.
 *
 * @example
 * ```tsx
 * <ShelfGrid items={items} look="poster" layout="grid" size="medium" show={["next"]} badge edits={edits} label="Watching" />
 * ```
 */
export default function ShelfGrid({ items, look, layout, size, show, badge, edits, label }: ShelfGridProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const point = usePointed((state) => state.point);
	const { ref, stop, onKeyDown, onStop } = useShelfKeys(items.length);

	// Constants
	const glides = !reduce && items.length <= MOST_GLIDING;

	return (
		<ul
			ref={ref}
			aria-label={label}
			data-flow-grid={layout}
			data-style={look}
			onKeyDown={onKeyDown}
			className={`m-0 list-none p-0 ${gridClass(look, layout, size)}`}
		>
			{items.map((item, index) => (
				<ShelfCard
					key={item.seriesId}
					item={item}
					look={look}
					size={size}
					show={show}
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
