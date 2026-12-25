import { useEffect, useEffectEvent, type RefObject } from "react";
import { isTypingTarget } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";

type UseListKeysOptions = {
	/** The list; each row's open button carries `data-row-open` and `data-source-id`. */
	listRef: RefObject<HTMLElement | null>;
	/** The filter box's wrapper: `/` focuses the input in it. */
	filterRef: RefObject<HTMLElement | null>;
	/** Space: turn the source on or rest it, or, while picking sources (Select), tick it. */
	onSpace: (id: string) => void;
	/** C: check it. */
	onCheck: (id: string) => void;
};

/** True when the key is someone else's: a text field, a dialog or menu, or a modifier held for a shortcut. */
function notOurs(event: KeyboardEvent): boolean {
	if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return true;
	return event.target instanceof Element && event.target.closest("[role='dialog'], [role='menu'], [role='listbox']") !== null;
}

/**
 * The Installed list's keys (F13): J / K move the focus row by row, Enter opens the sheet (the row's own button), Space turns the source on
 * or rests it (ticks it while picking), C checks it, / goes to the filter box.
 *
 * Why the focus and not a selection of its own: Enter, the focus ring and a screen reader then all follow the same row, as on Search.
 *
 * Trap: Space is taken only on the row's open button; on the switch, the Check button or a checkbox it stays theirs.
 *
 * @example
 * ```ts
 * useListKeys({ listRef, filterRef, onSpace: toggle, onCheck: check });
 * ```
 */
export default function useListKeys({ listRef, filterRef, onSpace, onCheck }: UseListKeysOptions): void {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	// Memoized Functions
	const onKey = useEffectEvent((event: KeyboardEvent): void => {
		if (notOurs(event)) return;
		if (event.key === "/") {
			const input = filterRef.current?.querySelector("input");
			if (!input) return;
			event.preventDefault();
			input.focus();
			input.select();
			return;
		}
		const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-row-open]") ?? [])];
		if (buttons.length === 0) return;
		const active = document.activeElement;
		const index = buttons.findIndex((button) => button.closest("li")?.contains(active) === true);
		const key = event.key.toLowerCase();
		if (key === "j" || key === "k") {
			event.preventDefault();
			const step = key === "j" ? 1 : -1;
			// With no row in focus, J starts at the top and K at the bottom.
			const next = index < 0 ? (step === 1 ? 0 : buttons.length - 1) : Math.min(buttons.length - 1, Math.max(0, index + step));
			const button = buttons[next];
			button?.focus({ preventScroll: true });
			button?.closest("li")?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
			return;
		}
		const id = buttons[index]?.dataset.sourceId;
		if (id === undefined) return;
		if (event.key === " " && event.target instanceof Element && event.target.matches("[data-row-open]")) {
			event.preventDefault();
			onSpace(id);
			return;
		}
		if (key === "c") {
			event.preventDefault();
			onCheck(id);
		}
	});

	// Effects
	useEffect(() => {
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, []);
}
