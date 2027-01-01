import { follow, panelRoom, panelWidth, rest as layFlat, spotFor, type Spot } from "./card.ts";
import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";

import type { LibraryCard } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";

type CardRestOptions = {
	item: LibraryItem;
	look: LibraryCard;
	/** The card has no name on it, so quick edit has it. */
	nameless: boolean;
	/** The pointer or the focus rests on it. */
	onPoint: (seriesId: number) => void;
	/** The focus is on it. */
	onStop: () => void;
};

type UseCardRest = {
	/** Where quick edit is. `null`: closed. */
	spot: Spot | null;
	/** Closes it after a list of it closed, when nothing is on the card any more. */
	settle: (from: HTMLElement) => void;
	/** For the card. */
	on: {
		onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
		onPointerMove: (event: PointerEvent<HTMLElement>) => void;
		onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
		onFocus: (event: FocusEvent<HTMLElement>) => void;
		onBlur: (event: FocusEvent<HTMLElement>) => void;
	};
};

/** Passing over a card on the way to another opens nothing. */
const REST_MS = 110;

/** These follow the pointer. */
const FOLLOWING: ReadonlySet<LibraryCard> = new Set(["print", "depth", "foil"]);

/** A list of quick edit is open over the page. The pointer and the focus are in it, and it goes with quick edit. */
const listOpen = (card: HTMLElement): boolean => card.querySelector("[data-popup-open]") !== null;

/**
 * Quick edit of a card opens while the pointer rests on it or the focus is in it, and goes with both.
 *
 * @example
 * ```tsx
 * const { spot, settle, on } = useCardRest({ item, look, nameless, onPoint, onStop });
 * <li {...on} />
 * ```
 */
export default function useCardRest({ item, look, nameless, onPoint, onStop }: CardRestOptions): UseCardRest {
	// Refs
	const timerRef = useRef<number | undefined>(undefined);
	/** The pointer is over the card, and has not moved there yet. */
	const stillRef = useRef<boolean>(false);

	// State
	/** Where quick edit is. `null`: closed. */
	const [spot, setSpot] = useState<Spot | null>(null);

	// Functions
	function rest(card: HTMLElement, wait: number): void {
		window.clearTimeout(timerRef.current);
		timerRef.current = window.setTimeout(() => {
			setSpot(spotFor(card, panelWidth(item), panelRoom(item, nameless)));
			onPoint(item.seriesId);
		}, wait);
	}

	function onPointerLeave({ currentTarget: card }: PointerEvent<HTMLElement>): void {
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
		onStop();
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

	// Effects
	useEffect(() => (): void => window.clearTimeout(timerRef.current), []);

	return { spot, settle, on: { onPointerEnter, onPointerMove, onPointerLeave, onFocus, onBlur } };
}
