import { spineRoom } from "../utils/face.ts";
import { memo, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import QuickEdit from "./QuickEdit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { nextText, waitingText } from "../utils/words.ts";
import { quickChoices, shelfPath } from "../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfRowTools from "./ShelfRowTools.tsx";
import WaitingBadge from "./WaitingBadge.tsx";
import { usePicked } from "../utils/picked.ts";
import PickMark from "./several/PickMark.tsx";
import ShelfFace from "./ShelfFace.tsx";
import { sideOf, type Deal } from "../utils/deal.ts";
import { WAVE_SECONDS } from "../utils/wave.ts";
import { Link } from "react-router";
import { m, type Variants } from "motion/react";

import type { LibraryCard, LibraryLayout, LibraryShow, LibrarySize } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";

type ShelfCardProps = {
	/** `popLayout` measures a card that leaves by it. */
	ref?: Ref<HTMLLIElement>;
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
	/** Cards glide to their new place, and come and go. Off on a large shelf and under reduced motion. */
	moves: boolean;
	/** How it comes and goes. */
	deal: Deal;
	/** How many are dealt before it. */
	turn: number;
	/** One of very many: it is only drawn near the window. */
	large: boolean;
	edits: LibraryEdits;
	onStop: (index: number) => void;
	/** The pointer or the focus rests on it. */
	onPoint: (seriesId: number) => void;
};

/** Passing over a card on the way to another opens nothing. */
const REST_MS = 110;

/** The panel under the card: moved to the side when it would leave the shelf, and up by `lift` when it would leave the window. */
type Side = "start" | "center" | "end";
type Spot = { side: Side; lift: number };
const SIDE_CLASS: Record<Side, string> = { start: "left-0", center: "left-1/2 -translate-x-1/2", end: "right-0" };
/** How high the panel is with air under it, and what a name on top adds. */
const PANEL_ROOM = 194;
const NAME_ROOM = 30;
/** Five shelves to pick from need more room than four. */
const panelWidth = ({ status }: LibraryItem): number => (quickChoices(status).length > 4 ? 384 : 304);

/** These follow the pointer. */
const FOLLOWING: ReadonlySet<LibraryCard> = new Set(["print", "depth", "foil"]);

/**
 * Dealt from the side of the tab you went to, or up from below. A card that leaves drops off the shelf. With a wave it stays where it is: the wave
 * takes it apart or prints it (`ShelfWave`), and it only goes once that is over.
 */
const DEAL: Variants = {
	away: (deal: Deal) => (deal === "wave" ? { opacity: 1 } : { opacity: 0, x: sideOf(deal) * 70, y: deal === "below" ? 34 : 0, rotate: sideOf(deal) * 4 }),
	here: { opacity: 1, x: 0, y: 0, rotate: 0 },
	gone: (deal: Deal) =>
		deal === "wave"
			? { opacity: 0, transition: { delay: WAVE_SECONDS + 0.25, duration: 0.01 } }
			: { opacity: 0, x: sideOf(deal) * -26, y: 46, rotate: sideOf(deal) * -3, transition: { duration: 0.26, ease: [0.5, 0, 0.9, 0.5] } },
};

/** Behind the wave, so a place is free before the next card takes it. */
const GLIDE = { type: "spring", stiffness: 210, damping: 28, delay: 0.14 } as const;

/** A list of quick edit is open over the page. The pointer and the focus are in it, and it goes with quick edit. */
const listOpen = (card: HTMLElement): boolean => card.querySelector("[data-popup-open]") !== null;

function follow(card: HTMLElement, event: PointerEvent<HTMLElement>): void {
	const box = card.getBoundingClientRect();
	const x = (event.clientX - box.left) / box.width;
	const y = (event.clientY - box.top) / box.height;
	card.style.setProperty("--px", `${x * 100}%`);
	card.style.setProperty("--py", `${y * 100}%`);
	card.style.setProperty("--ry", String((x - 0.5) * 26));
	card.style.setProperty("--rx", String((0.5 - y) * 18));
}

function spotFor(card: HTMLElement, width: number, height: number): Spot {
	const box = card.getBoundingClientRect();
	const shelf = (card.parentElement ?? card).getBoundingClientRect();
	const middle = box.left + box.width / 2;
	const floor = document.getElementById("enten-main")?.getBoundingClientRect().bottom ?? window.innerHeight;
	const lift = Math.min(Math.max(0, box.bottom + height - floor), box.height);
	if (middle - width / 2 < shelf.left) return { side: "start", lift };
	return { side: middle + width / 2 > shelf.right ? "end" : "center", lift };
}

/**
 * A series on the shelf: its face, and quick edit while the pointer rests on it or the focus is in it (F155, F167, F172). *E* opens the editor
 * of the series and the space bar *A look inside*.
 *
 * Where quick edit goes: at the foot of the picture of a *Poster* that is large enough, else in a panel under the card. The other styles have
 * something to show under the pointer. The panel says the name only where the card does not.
 *
 * While *Select* is on (F71), a press picks it and quick edit stays away. Ctrl and a press turns it on.
 *
 * Trap: the scroll margin keeps the card with the focus from under the bar.
 * Trap: `memo`. The shelf can hold hundreds, so everything it is given has to stay the same object while nothing changes.
 *
 * @example
 * ```tsx
 * <ShelfCard item={item} look="poster" layout="grid" size="medium" show={show} index={0} tabbable badge moves deal="below" turn={0} large={false} edits={edits} onStop={setStop} onPoint={point} />
 * ```
 */
function ShelfCard(props: ShelfCardProps): ReactNode {
	// Props
	const { ref, item, look, layout, size, show, index, tabbable, badge, moves, deal, turn, large, edits, onStop, onPoint } = props;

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
	const over = look === "poster" && layout === "grid" && size !== "small";
	const nameless = look === "spine" || layout === "compact";
	const spoken = [
		title,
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
			setSpot(spotFor(card, panelWidth(item), nameless ? PANEL_ROOM + NAME_ROOM : PANEL_ROOM));
			onPoint(seriesId);
		}, wait);
	}

	function leave(card: HTMLElement): void {
		stillRef.current = false;
		window.clearTimeout(timerRef.current);
		for (const name of ["--px", "--py", "--rx", "--ry"]) card.querySelector<HTMLElement>(".lib-card")?.style.removeProperty(name);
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
		const face = FOLLOWING.has(look) && event.pointerType === "mouse" ? event.currentTarget.querySelector<HTMLElement>(".lib-card") : null;
		if (face) follow(face, event);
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
				row && "flex items-center gap-3 border-b border-border/60 py-2.5 last:border-0",
			)}
		>
			{selecting && <PickMark on={picked} row={row} />}
			<div className={cn("relative", row && "flex min-w-0 flex-1")}>
				<Link
					data-shelf-link
					to={shelfPath(item)}
					draggable={false}
					aria-label={spoken}
					onClick={onClick}
					onKeyDown={onKeyDown}
					role={selecting ? "checkbox" : undefined}
					aria-checked={selecting ? picked : undefined}
					aria-keyshortcuts={selecting ? undefined : "E Space"}
					tabIndex={tabbable ? 0 : -1}
					className={cn(FOCUS_RING, "block w-full min-w-0 scroll-mt-36 rounded-[14px] text-left", selecting ? "scroll-mb-28" : "scroll-mb-8", row && "flex")}
				>
					<ShelfFace item={item} look={look} layout={layout} show={show} badge={badge} />
				</Link>
				{open && over && (
					<div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex aspect-2/3 flex-col justify-end">
						<QuickEdit onArt item={item} edits={edits} onListClosed={settle} className="pointer-events-auto" />
					</div>
				)}
			</div>
			{open && !over && !row && (
				// Padding, not a margin: the pointer must not leave the card on its way down.
				<div style={{ width: panelWidth(item), marginTop: -spot.lift }} className={cn("absolute top-full z-20 pt-2", SIDE_CLASS[spot.side])}>
					<QuickEdit item={item} edits={edits} onListClosed={settle} heading={nameless ? title : undefined} />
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
