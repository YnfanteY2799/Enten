import { isTypingTarget } from "@/utils/functions/helpers.ts";
import { useEffect, useRef } from "react";
import useGoOn from "./useGoOn.ts";
import { usePicked } from "./picked.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/** What a letter belongs to while it is open or has the focus: a list goes to the entry that starts with it. */
const OPEN = '[role="dialog"], [role="menu"], [role="listbox"]';
const LISTS = '[role="combobox"], select';

/** The card under the pointer and the one with the focus: first the one that was reached last. */
function cardNow(pointing: boolean): HTMLElement | null {
	const focused = document.activeElement?.closest<HTMLElement>("[data-play-card]") ?? null;
	const pointed = document.querySelector<HTMLElement>("[data-play-card]:hover");
	return pointing ? (pointed ?? focused) : (focused ?? pointed);
}

/**
 * *P* on a card of the shelf goes on with its series (D-88): *Watch E12*, or *Find E12* when it is not here.
 *
 * Why one listener for the page: under the pointer no card has the focus, so the key never reaches it.
 * Trap: a press on the heart of one card leaves the focus there while the pointer is on another by now. So what moved last counts.
 *
 * @example
 * ```ts
 * usePlayKey(shown);
 * ```
 */
export default function usePlayKey(items: ReadonlyArray<LibraryItem>): void {
	// Refs
	const pressRef = useRef<((event: KeyboardEvent) => void) | null>(null);
	/** The pointer moved after the focus did. */
	const pointingRef = useRef<boolean>(false);

	// Hooks
	const goOn = useGoOn();

	// Functions
	function onPress(event: KeyboardEvent): void {
		if (event.key.toLowerCase() !== "p" || event.repeat || event.defaultPrevented) return;
		if (event.ctrlKey || event.metaKey || event.altKey || usePicked.getState().on) return;
		if (isTypingTarget(event.target) || (event.target instanceof Element && event.target.closest(LISTS)) || document.querySelector(OPEN)) return;
		const seriesId = Number(cardNow(pointingRef.current)?.dataset.playCard);
		const item = items.find((one) => one.seriesId === seriesId);
		if (!item) return;
		event.preventDefault();
		goOn(item);
	}

	// Effects
	useEffect(() => {
		pressRef.current = onPress;
	});

	useEffect(() => {
		const listen = (event: KeyboardEvent): void => pressRef.current?.(event);
		const onMove = (): void => {
			pointingRef.current = true;
		};
		const onFocus = (): void => {
			pointingRef.current = false;
		};
		window.addEventListener("keydown", listen);
		window.addEventListener("focusin", onFocus);
		window.addEventListener("pointermove", onMove, { passive: true });
		return (): void => {
			window.removeEventListener("keydown", listen);
			window.removeEventListener("focusin", onFocus);
			window.removeEventListener("pointermove", onMove);
		};
	}, []);
}
