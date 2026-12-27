import { AnimatePresence, useReducedMotion } from "motion/react";
import useShelfKeys from "../utils/useShelfKeys.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../utils/pointed.ts";
import { gridClass } from "../utils/grids.ts";
import ShelfCard from "./ShelfCard.tsx";

import type { LibraryCard, LibraryGroup, LibraryLayout, LibraryShow, LibrarySize } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { ShelfGroup } from "../utils/grouping.ts";
import type { Deal } from "../utils/deal.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ShelfGridProps = {
	mode: Mode;
	/** One shelf, or one for each genre, decade, maker or stage. */
	groups: ReadonlyArray<ShelfGroup>;
	by: LibraryGroup;
	look: LibraryCard;
	layout: LibraryLayout;
	/** For the grid. */
	size: LibrarySize;
	show: ReadonlyArray<LibraryShow>;
	badge: boolean;
	edits: LibraryEdits;
	/** How cards come and go. */
	deal: Deal;
	/** What the list is, for screen readers. */
	label: string;
};

/** Cards glide, drop and are dealt up to this many: measuring more of them costs more than it shows. */
const MOST_MOVING = 80;
/** Only the first ones come one after the other. */
const DEALT = 14;

function groupName(key: string | null, by: LibraryGroup, mode: Mode, t: IntlState["t"]): string {
	if (key === null) return t(`library.group.unknown.${by}`, { mode });
	if (by === "genre") return genreName(key, t);
	if (by === "decade") return t("library.group.years", { year: key });
	return by === "stage" ? t(`library.far.${key}`, { mode }) : key;
}

/**
 * The shelf: every series in the chosen card style and layout. One tab stop, then the arrows, also from one shelf to the next.
 *
 * @example
 * ```tsx
 * <ShelfGrid mode="anime" groups={groups} by="none" look="poster" layout="grid" size="medium" show={["next"]} badge edits={edits} deal="below" label="Watching" />
 * ```
 */
export default function ShelfGrid({ mode, groups, by, look, layout, size, show, badge, edits, deal, label }: ShelfGridProps): ReactNode {
	// Constants
	const count = groups.reduce((sum, { items }) => sum + items.length, 0);
	const starts = groups.map((_, place) => groups.slice(0, place).reduce((sum, { items }) => sum + items.length, 0));

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const point = usePointed((state) => state.point);
	const { ref, stop, onKeyDown, onStop } = useShelfKeys<HTMLDivElement>(count);

	// Constants
	const large = count > MOST_MOVING;
	const moves = !reduce && !large;

	// Functions
	function renderShelf({ key, items }: ShelfGroup, start: number): ReactNode {
		const name = by === "none" ? null : groupName(key, by, mode, t);
		return (
			<section key={key ?? "-"} aria-label={name ?? undefined}>
				{name !== null && (
					<h2 className="mb-4 flex items-baseline gap-2.5 font-heading text-[22px] leading-tight font-bold">
						{name} <span className="font-sans text-[13px] font-medium text-muted-foreground tabular-nums">{items.length}</span>
					</h2>
				)}
				<ul data-flow-grid={layout} data-style={look} aria-label={name ?? label} className={`relative m-0 list-none p-0 ${gridClass(look, layout, size)}`}>
					<AnimatePresence mode="popLayout" custom={deal}>
						{items.map((item, index) => (
							<ShelfCard
								key={item.seriesId}
								item={item}
								look={look}
								size={size}
								show={show}
								deal={deal}
								badge={badge}
								edits={edits}
								large={large}
								moves={moves}
								layout={layout}
								onStop={onStop}
								onPoint={point}
								index={start + index}
								tabbable={start + index === stop}
								turn={Math.min(start + index, DEALT)}
							/>
						))}
					</AnimatePresence>
				</ul>
			</section>
		);
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the arrows go from card to card, which are links.
		<div ref={ref} onKeyDown={onKeyDown} className="flex flex-col gap-10">
			{groups.map((group, place) => renderShelf(group, starts[place] ?? 0))}
		</div>
	);
}
