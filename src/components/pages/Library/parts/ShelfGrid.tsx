import { AnimatePresence, useReducedMotion } from "motion/react";
import useShelfKeys from "../utils/useShelfKeys.ts";
import useTrayRow from "../utils/useTrayRow.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../utils/pointed.ts";
import { gridClass } from "../utils/grids.ts";
import { foldShelf, isOpen, stackPath, type Slot } from "../utils/stacks.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import StackPlace from "./stacks/StackPlace.tsx";
import StackTray from "./stacks/StackTray.tsx";
import ShelfCard from "./ShelfCard.tsx";
import { useCallback, useMemo, useState, type ReactNode } from "react";

import type { LibraryCard, LibraryGroup, LibraryLayout, LibraryShow, LibrarySize } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { ShelfGroup } from "../utils/grouping.ts";
import type { Deal } from "../utils/deal.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Franchise, LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type ShelfGridProps = {
	mode: Mode;
	/** One shelf, or one for each genre, decade, maker or stage. */
	groups: ReadonlyArray<ShelfGroup>;
	by: LibraryGroup;
	/** The stories whose parts share a card. Empty: every series has its own. */
	franchises: ReadonlyArray<Franchise>;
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
 * The parts of one story share a card (D-88). Pressing it opens them under its row (`?franchise=<id>`), and the cards after it fill the row.
 *
 * @example
 * ```tsx
 * <ShelfGrid mode="anime" groups={groups} by="none" franchises={franchises} look="poster" layout="grid" size="medium" show={["next"]} badge edits={edits} deal="below" label="Watching" />
 * ```
 */
export default function ShelfGrid({ mode, groups, by, franchises, look, layout, size, show, badge, edits, deal, label }: ShelfGridProps): ReactNode {
	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();

	// State
	/** How many trays have gone. */
	const [folded, setFolded] = useState<number>(0);

	// Memoized Constants
	const shelves = useMemo(() => groups.map(({ key, items }) => ({ key, count: items.length, slots: foldShelf(items, franchises) })), [groups, franchises]);

	// Memoized Functions
	const onFold = useCallback((): void => setFolded((times) => times + 1), []);

	// Constants
	const open = Number(params.get("franchise")) || null;
	/** What is drawn before each shelf: the arrows go through all of it in this order. */
	const sizes = shelves.map(({ slots }) => slots.reduce((sum, { stack }) => sum + 1 + (stack && isOpen(stack, open) ? stack.parts.length : 0), 0));
	const count = sizes.reduce((sum, size) => sum + size, 0);
	const starts = sizes.map((_, place) => sizes.slice(0, place).reduce((sum, size) => sum + size, 0));

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const point = usePointed((state) => state.point);
	const { ref, stop, onKeyDown, onStop } = useShelfKeys<HTMLDivElement>(count);
	useTrayRow(ref, look === "spine" && franchises.length > 0);

	const grid = gridClass(look, layout, size);
	const large = count > MOST_MOVING;
	const moves = !reduce && !large;

	// Functions
	function renderCard(item: LibraryItem, index: number, stack: Slot["stack"] = null): ReactNode {
		const opened = stack !== null && isOpen(stack, open);
		return (
			<ShelfCard
				key={item.seriesId}
				item={item}
				look={look}
				show={show}
				deal={deal}
				badge={badge}
				edits={edits}
				large={large}
				moves={moves}
				index={index}
				stack={stack}
				layout={layout}
				onStop={onStop}
				onPoint={point}
				folded={moves ? folded : 0}
				stackOpen={opened}
				tabbable={index === stop}
				turn={Math.min(index, DEALT)}
				stackTo={stack ? stackPath(params, opened ? null : stack.id) : undefined}
			/>
		);
	}

	function renderSlots(slots: ReadonlyArray<Slot>, start: number): ReactNode {
		let index = start;
		return slots.flatMap(({ item, stack }) => {
			const card = renderCard(item, index++, stack);
			if (!stack) return [card];
			const opened = isOpen(stack, open);
			const first = index;
			if (opened) index += stack.parts.length;
			return [
				card,
				<StackPlace key={`tray-${stack.id}`} onFold={onFold}>
					{opened && (
						<StackTray stack={stack} edits={edits} onClose={(): void => patchParams({ franchise: null })}>
							<ol data-style={look} aria-label={stack.title} className={`relative m-0 list-none p-0 ${grid}`}>
								{stack.parts.map((part, place) => renderCard(part, first + place))}
							</ol>
						</StackTray>
					)}
				</StackPlace>,
			];
		});
	}

	function renderShelf({ key, count: series, slots }: (typeof shelves)[number], start: number): ReactNode {
		const name = by === "none" ? null : groupName(key, by, mode, t);
		return (
			<section key={key ?? "-"} aria-label={name ?? undefined}>
				{name !== null && (
					<h2 className="mb-4 flex items-baseline gap-2.5 font-heading text-[22px] leading-tight font-bold">
						{name} <span className="font-sans text-[13px] font-medium text-muted-foreground tabular-nums">{series}</span>
					</h2>
				)}
				<ul
					data-flow-grid={layout}
					data-style={look}
					aria-label={name ?? label}
					className={`relative m-0 list-none p-0 ${grid} ${franchises.length > 0 ? "grid-flow-row-dense" : ""}`}
				>
					{/* Without `moves` nothing glides, so a card need not hear of the others: by default each one is drawn again whenever this list is. */}
					<AnimatePresence mode="popLayout" custom={deal} presenceAffectsLayout={moves}>
						{renderSlots(slots, start)}
					</AnimatePresence>
				</ul>
			</section>
		);
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the arrows go from card to card, which are links.
		<div ref={ref} onKeyDown={onKeyDown} className="flex flex-col gap-10">
			{shelves.map((shelf, place) => renderShelf(shelf, starts[place] ?? 0))}
		</div>
	);
}
