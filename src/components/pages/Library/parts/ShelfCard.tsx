import { memo, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import QuickEdit, { QuickActions } from "./QuickEdit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { nextText } from "../utils/words.ts";
import { shelfPath } from "../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfRowTools from "./ShelfRowTools.tsx";
import WaitingBadge from "./WaitingBadge.tsx";
import ReadyBadge from "./ReadyBadge.tsx";
import ShelfFace from "./ShelfFace.tsx";
import { Link } from "react-router";
import { m } from "motion/react";

import type { LibraryCard, LibraryLayout, LibraryShow, LibrarySize } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";

type ShelfCardProps = {
	item: LibraryItem;
	look: LibraryCard;
	layout: LibraryLayout;
	size: LibrarySize;
	show: ReadonlyArray<LibraryShow>;
	/** Its place on the shelf, from 0. */
	index: number;
	/** The one Tab lands on. */
	tabbable: boolean;
	badge: boolean;
	/** Cards glide to their new place when the shelf changes. Off on a large shelf and under reduced motion. */
	glides: boolean;
	edits: LibraryEdits;
	onStop: (index: number) => void;
	/** The pointer or the focus rests on it. */
	onPoint: (seriesId: number) => void;
};

/** Passing over a card on the way to another opens nothing. */
const REST_MS = 110;

/** A quick edit under the card, moved to the side when it would leave the shelf. */
type Side = "start" | "center" | "end";
const SIDE_CLASS: Record<Side, string> = { start: "left-0", center: "left-1/2 -translate-x-1/2", end: "right-0" };
const PANEL_WIDTH = 232;

function sideOf(card: HTMLElement): Side {
	const box = card.getBoundingClientRect();
	const shelf = (card.parentElement ?? card).getBoundingClientRect();
	const middle = box.left + box.width / 2;
	if (middle - PANEL_WIDTH / 2 < shelf.left) return "start";
	return middle + PANEL_WIDTH / 2 > shelf.right ? "end" : "center";
}

/**
 * A series on the shelf: its face, the badge, and quick edit while the pointer rests on it or the focus is in it (F155, F167, F172). *E* opens
 * the editor of the series.
 *
 * Where quick edit goes: over the picture where there is room (poster, banner, info), else under the card with the name on top, because a
 * spine or a small cover does not say it.
 *
 * Trap: the scroll margin keeps the card with the focus from under the bar, which is three lines high in a narrow window.
 *
 * Trap: `memo`. The shelf can hold hundreds, so everything it is given has to stay the same object while nothing changes.
 *
 * @example
 * ```tsx
 * <ShelfCard item={item} look="poster" layout="grid" size="medium" show={show} index={0} tabbable badge glides edits={edits} onStop={setStop} onPoint={point} />
 * ```
 */
function ShelfCard(props: ShelfCardProps): ReactNode {
	// Props
	const { item, look, layout, size, show, index, tabbable, badge, glides, edits, onStop, onPoint } = props;

	// Refs
	const timerRef = useRef<number | undefined>(undefined);
	/** The pointer is over the card, and has not moved there yet. */
	const stillRef = useRef<boolean>(false);

	// State
	const [side, setSide] = useState<Side | null>(null);

	// Hooks
	const words = useIntl();

	// Constants
	const { seriesId, title } = item;
	const open = side !== null;
	const row = layout === "list";
	const cover = look === "poster" || look === "book";
	// A small cover is narrower than quick edit.
	const under = !row && (layout === "compact" || look === "spine" || look === "minimal" || (cover && size === "small"));
	const next = nextText(item, words);

	// Functions
	function rest(card: HTMLElement, wait: number): void {
		window.clearTimeout(timerRef.current);
		timerRef.current = window.setTimeout(() => {
			setSide(sideOf(card));
			onPoint(seriesId);
		}, wait);
	}

	function leave(card: HTMLElement): void {
		stillRef.current = false;
		window.clearTimeout(timerRef.current);
		// The pointer can leave while the keyboard is still in quick edit.
		if (!card.contains(document.activeElement)) setSide(null);
	}

	function onPointerEnter(event: PointerEvent<HTMLElement>): void {
		if (event.pointerType !== "mouse") return;
		// The arrows scroll the shelf under a pointer that lies still, and that also "enters": wait until it really moves, so it does not take
		// the hero from the card with the focus.
		stillRef.current = Boolean(document.activeElement?.matches("[data-shelf-link]:focus-visible"));
		if (!stillRef.current) rest(event.currentTarget, REST_MS);
	}

	function onPointerMove(event: PointerEvent<HTMLElement>): void {
		if (!stillRef.current) return;
		stillRef.current = false;
		rest(event.currentTarget, REST_MS);
	}

	function onFocus(event: FocusEvent<HTMLElement>): void {
		onStop(index);
		if (event.target.matches(":focus-visible")) rest(event.currentTarget, 0);
	}

	function onBlur(event: FocusEvent<HTMLElement>): void {
		if (event.currentTarget.contains(event.relatedTarget)) return;
		window.clearTimeout(timerRef.current);
		if (!event.currentTarget.matches(":hover")) setSide(null);
	}

	function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>): void {
		if (event.key.toLowerCase() !== "e" || event.ctrlKey || event.metaKey || event.altKey) return;
		event.preventDefault();
		edits.open(seriesId);
	}

	// Effects
	useEffect(() => (): void => window.clearTimeout(timerRef.current), []);

	return (
		<m.li
			data-card-style={look}
			data-flow-card={seriesId}
			layout={glides ? "position" : false}
			transition={{ layout: { type: "spring", stiffness: 420, damping: 38 } }}
			onPointerMove={onPointerMove}
			onPointerEnter={onPointerEnter}
			onPointerLeave={(event): void => leave(event.currentTarget)}
			onFocus={onFocus}
			onBlur={onBlur}
			className={cn("group/shelf relative min-w-0", open && "z-20", row && "flex items-center gap-3 border-b border-border/60 py-2.5 last:border-0")}
		>
			<div
				className={cn(
					"relative",
					row ? "flex min-w-0 flex-1" : "h-full transition-transform duration-300 ease-out motion-reduce:transition-none",
					!row && open && "motion-safe:-translate-y-1",
				)}
			>
				<Link
					data-shelf-link
					to={shelfPath(item)}
					draggable={false}
					onKeyDown={onKeyDown}
					aria-keyshortcuts="E"
					tabIndex={tabbable ? 0 : -1}
					aria-label={`${title}, ${next}`}
					className={cn(FOCUS_RING, "block w-full min-w-0 scroll-mt-42 scroll-mb-8 text-left", row ? "flex rounded-lg" : "h-full rounded-[16px]")}
				>
					<ShelfFace item={item} look={look} layout={layout} show={show} />
				</Link>
				{badge && !row && look === "book" && (
					<ReadyBadge item={item} className={cn("pointer-events-none absolute top-2 right-2 bg-black/75 text-white", open && !under && "invisible")} />
				)}
				{badge && !row && look !== "book" && (
					<WaitingBadge
						item={item}
						className={cn("pointer-events-none absolute", look === "minimal" ? "top-2.5 right-0" : look === "spine" ? "-top-2 -right-1.5" : "top-2 left-2")}
					/>
				)}
				{open && !under && !row && (
					<div
						className={cn(
							"pointer-events-none absolute z-10 flex flex-col p-2",
							cover && "inset-x-0 top-0 justify-between",
							cover && (look === "book" ? "aspect-3/4" : "aspect-2/3"),
							look === "banner" && "top-0 right-0 w-62",
							look === "info" && "right-0 bottom-0 w-62",
						)}
					>
						{cover && <QuickActions item={item} edits={edits} className="pointer-events-auto self-end" />}
						<QuickEdit item={item} edits={edits} withActions={!cover} className="pointer-events-auto" />
					</div>
				)}
			</div>
			{open && under && (
				// Padding, not a margin: the pointer must not leave the card on its way down.
				<div className={cn("absolute top-full z-20 w-58 pt-2", SIDE_CLASS[side])}>
					<QuickEdit withActions item={item} edits={edits} heading={look === "minimal" ? undefined : `${title} · ${next}`} />
				</div>
			)}
			{row && badge && (
				// Its room is kept on every line, so the progress lines stay under each other.
				<span className="flex w-9 shrink-0 justify-center">
					<WaitingBadge item={item} />
				</span>
			)}
			{row && <ShelfRowTools item={item} edits={edits} shown={open} />}
		</m.li>
	);
}

export default memo(ShelfCard);
