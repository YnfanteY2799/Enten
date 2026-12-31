import { spineRoom } from "../utils/face.ts";
import { memo, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import QuickEdit from "./QuickEdit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { nextText, waitingText } from "../utils/words.ts";
import { shelfPath } from "../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfRowTools from "./ShelfRowTools.tsx";
import WaitingBadge from "./WaitingBadge.tsx";
import StackMark from "./stacks/StackMark.tsx";
import { usePicked } from "../utils/picked.ts";
import PickMark from "./several/PickMark.tsx";
import ShelfFace from "./ShelfFace.tsx";
import { DEAL, follow, GLIDE, holdsPanel, panelRoom, panelWidth, rest as layFlat, SIDE_CLASS, spotFor, turnAsCard, type Spot } from "../utils/card.ts";
import { Link } from "react-router";
import { m } from "motion/react";

import type { LibraryCard, LibraryLayout, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Stack } from "../utils/stacks.ts";
import type { Deal } from "../utils/deal.ts";

type ShelfCardProps = {
	/** `popLayout` measures a card that leaves by it. */
	ref?: Ref<HTMLLIElement>;
	item: LibraryItem;
	look: LibraryCard;
	layout: LibraryLayout;
	show: ReadonlyArray<LibraryShow>;
	/** Its place on the shelf, from 0. */
	index: number;
	/** The one Tab lands on. */
	tabbable: boolean;
	badge: boolean;
	/** Cards glide to their new place, and come and go. Off on a large shelf and under reduced motion. */
	moves: boolean;
	/** How it comes and goes. */
	deal: Deal;
	/** How many are dealt before it. */
	turn: number;
	/** One of very many: it is only drawn near the window. */
	large: boolean;
	edits: LibraryEdits;
	/** It stands for a whole story: a press opens it, at `stackTo`. */
	stack?: Stack | null;
	stackTo?: string;
	stackOpen?: boolean;
	/** Not read. Another number draws the card again, so it glides to where it stands now. */
	folded?: number;
	onStop: (index: number) => void;
	/** The pointer or the focus rests on it. */
	onPoint: (seriesId: number) => void;
};

/** Passing over a card on the way to another opens nothing. */
const REST_MS = 110;

/** These follow the pointer. */
const FOLLOWING: ReadonlySet<LibraryCard> = new Set(["print", "depth", "foil"]);

/** The whole card turns, and quick edit on it. */
const TILTING: ReadonlySet<LibraryCard> = new Set(["depth", "foil"]);
/** How far the drawer reaches behind the card, in pixels. */
const TUCK = 18;

/** A list of quick edit is open over the page. The pointer and the focus are in it, and it goes with quick edit. */
const listOpen = (card: HTMLElement): boolean => card.querySelector("[data-popup-open]") !== null;

/**
 * A series on the shelf: its face, and quick edit while the pointer rests on it or the focus is in it (F155, F167, F172). *E* opens the editor and
 * the space bar *A look inside*. *P* goes on with it: `usePlayKey`, for the whole shelf.
 *
 * Quick edit is part of the card: on the foot of its picture, or a drawer that slides out from under a card with no room for it (`holdsPanel`), with
 * the name where the card has none.
 *
 * With a `stack` it is the part of a story to go on with (D-88), and a press opens the story in its place. The rest is about that part.
 *
 * While *Select* is on (F71), a press picks it and quick edit stays away. Ctrl and a press turns it on.
 *
 * Trap: the scroll margin keeps the card with the focus from under the bar.
 * Trap: `memo`. The shelf can hold hundreds, so everything it is given has to stay the same object while nothing changes.
 *
 * @example
 * ```tsx
 * <ShelfCard item={item} look="poster" layout="grid" show={show} index={0} tabbable badge moves deal="below" turn={0} large={false} edits={edits} onStop={setStop} onPoint={point} />
 * ```
 */
function ShelfCard(props: ShelfCardProps): ReactNode {
	// Props
	const { ref, item, look, layout, show, index, tabbable, badge, moves, deal, turn, large, edits, stack = null, stackTo, stackOpen, onStop, onPoint } = props;

	// Refs
	const timerRef = useRef<number | undefined>(undefined);
	/** The pointer is over the card, and has not moved there yet. */
	const stillRef = useRef<boolean>(false);

	// State
	/** Where quick edit is. `null`: closed. */
	const [spot, setSpot] = useState<Spot | null>(null);

	// Hooks
	const words = useIntl();
	const selecting = usePicked((state) => state.on);
	const picked = usePicked((state) => state.on && state.ids.has(item.seriesId));
	const press = usePicked((state) => state.press);

	// Constants
	const { seriesId, title } = item;
	const open = spot !== null && !selecting;
	const row = layout === "list";
	const over = holdsPanel(look, layout);
	const drawer = open && !over && !row;
	/** Near the lower edge of the window the drawer goes up over the card, and is in front of it. */
	const tucked = drawer && spot.lift === 0;
	const nameless = look === "spine" || layout === "compact";
	const spoken = [
		title,
		stack && words.t("library.stack.spoken", { count: stack.parts.length, name: stack.title }),
		item.favorite !== null && words.t("library.favorite.is"),
		item.note !== null && words.t("library.note.is"),
		nextText(item, words),
		item.waiting > 0 && waitingText(item.waiting, item.mode, words.t),
	]
		.filter(Boolean)
		.join(", ");

	// Functions
	function rest(card: HTMLElement, wait: number): void {
		window.clearTimeout(timerRef.current);
		timerRef.current = window.setTimeout(() => {
			setSpot(spotFor(card, panelWidth(item), panelRoom(item, nameless)));
			onPoint(seriesId);
		}, wait);
	}

	function leave(card: HTMLElement): void {
		stillRef.current = false;
		window.clearTimeout(timerRef.current);
		layFlat(card);
		// The pointer can leave while the keyboard is still in quick edit.
		if (!card.contains(document.activeElement) && !listOpen(card)) setSpot(null);
	}

	function onPointerEnter(event: PointerEvent<HTMLElement>): void {
		if (event.pointerType !== "mouse") return;
		// The arrows scroll the shelf under a pointer that lies still, and that also "enters": wait until it really moves, so it does not take
		// the hero from the card with the focus.
		stillRef.current = Boolean(document.activeElement?.matches("[data-shelf-link]:focus-visible"));
		if (!stillRef.current) rest(event.currentTarget, REST_MS);
	}

	function onPointerMove(event: PointerEvent<HTMLElement>): void {
		if (FOLLOWING.has(look) && event.pointerType === "mouse") follow(event.currentTarget, event);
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
		if (!event.currentTarget.matches(":hover") && !listOpen(event.currentTarget)) setSpot(null);
	}

	function settle(from: HTMLElement): void {
		const card = from.closest("li");
		if (card && !card.matches(":hover") && !card.querySelector(":focus-visible")) setSpot(null);
	}

	function onClick(event: MouseEvent<HTMLAnchorElement>): void {
		if (!selecting && !event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		press(seriesId, event.shiftKey);
	}

	function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (selecting) {
			if (event.key !== " ") return;
			event.preventDefault();
			press(seriesId, event.shiftKey);
			return;
		}
		const run = event.key === " " ? edits.look : event.key.toLowerCase() === "e" ? edits.open : null;
		if (!run) return;
		event.preventDefault();
		run(seriesId);
	}

	// Effects
	useEffect(() => (): void => window.clearTimeout(timerRef.current), []);

	return (
		<m.li
			ref={ref}
			custom={deal}
			variants={DEAL}
			data-card-style={look}
			data-flow-card={seriesId}
			data-play-card={seriesId}
			style={look === "spine" && !row ? spineRoom(item) : undefined}
			animate="here"
			exit={moves ? "gone" : undefined}
			initial={moves ? "away" : false}
			layout={moves ? "position" : false}
			transition={{
				default: { type: "spring", stiffness: 300, damping: 24, delay: 0.06 + turn * 0.028 },
				opacity: { duration: 0.2, delay: 0.06 + turn * 0.028 },
				layout: deal === "wave" ? GLIDE : { type: "spring", stiffness: 420, damping: 38 },
			}}
			onPointerMove={onPointerMove}
			onPointerEnter={onPointerEnter}
			onPointerLeave={(event): void => leave(event.currentTarget)}
			onFocus={onFocus}
			onBlur={onBlur}
			className={cn(
				"group/shelf relative min-w-0",
				open && "z-20",
				selecting && "isolate select-none",
				selecting && row && "ps-12",
				large && !open && "[contain-intrinsic-size:auto_18rem] [content-visibility:auto] [overflow-clip-margin:28px]",
				row && "flex items-center gap-3 border-b border-border/60 py-2.5 last:border-0 @max-2xl:pe-10",
			)}
		>
			{selecting && <PickMark on={picked} row={row} />}
			<div className={cn("relative", stack && "isolate", tucked && "z-30", row && "flex min-w-0 flex-1")}>
				{stack && !row && <StackMark stack={stack} open={stackOpen} look={look} compact={layout === "compact"} />}
				<Link
					data-shelf-link
					data-open={open || undefined}
					to={stackTo ?? shelfPath(item)}
					draggable={false}
					aria-label={spoken}
					onClick={onClick}
					onKeyDown={onKeyDown}
					role={selecting ? "checkbox" : undefined}
					aria-expanded={stack ? stackOpen : undefined}
					aria-checked={selecting ? picked : undefined}
					aria-keyshortcuts={selecting ? undefined : "E P Space"}
					tabIndex={tabbable ? 0 : -1}
					className={cn(FOCUS_RING, "block w-full min-w-0 scroll-mt-36 rounded-[14px] text-left", selecting ? "scroll-mb-28" : "scroll-mb-8", row && "flex")}
				>
					<ShelfFace item={item} look={look} layout={layout} show={show} badge={badge} parts={stack?.parts.length} />
				</Link>
				{open && over && (
					<div
						ref={TILTING.has(look) ? turnAsCard : undefined}
						data-tilt={look}
						className={cn(
							"pointer-events-none absolute inset-x-0 top-0 z-10 flex aspect-2/3 flex-col justify-end",
							TILTING.has(look) && "lib-tilt",
							look === "book" && "right-[-7%] left-[26%]",
						)}
					>
						<QuickEdit onArt item={item} edits={edits} onListClosed={settle} className="pointer-events-auto" />
					</div>
				)}
			</div>
			{drawer && (
				// As wide as the card, or as it needs. It starts behind the card, so there is no gap the pointer could leave through.
				<div
					style={{ minWidth: panelWidth(item), marginTop: tucked ? -TUCK : -spot.lift }}
					className={cn("absolute top-full z-20 w-full", SIDE_CLASS[spot.side])}
				>
					<QuickEdit
						item={item}
						edits={edits}
						onListClosed={settle}
						heading={nameless ? title : undefined}
						style={tucked ? { paddingTop: TUCK + 12 } : undefined}
					/>
				</div>
			)}
			{row && badge && (
				// Its room is kept on every line, so the progress lines stay under each other.
				<span className="flex w-9 shrink-0 justify-center">
					<WaitingBadge item={item} />
				</span>
			)}
			{row && <ShelfRowTools item={item} edits={edits} shown={open} onListClosed={settle} />}
		</m.li>
	);
}

export default memo(ShelfCard);
