import { MEDIA_QUERIES, getMediaQuerySnapshot, subscribeToMediaQuery, getDrawerLayoutServerSnapshot } from "../../shared/media-queries.ts";
import { useCallback, useState, useSyncExternalStore } from "react";

import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import type { Icon } from "@phosphor-icons/react";

export type CommandItem = {
	id: string;
	icon?: Icon;
	/** A small cover, in the place of the icon. */
	image?: string;
	label: string;
	hint?: string;
	group?: string;
	badge?: ReactNode;
	/** Shown, but skipped by arrows and Enter. */
	disabled?: boolean;
	onSelect: () => void;
	keywords?: Array<string>;
};

export type CommandPaletteWidth = "sm" | "md" | "lg";

export const WIDTH_CLASS: Record<CommandPaletteWidth, string> = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl" };

const FOCUSABLE_SELECTOR =
	"a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function listFocusable(root: HTMLElement): Array<HTMLElement> {
	return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => element.tabIndex >= 0);
}

/** Keep Tab inside the panel. Shift+Tab on the first control wraps to the last. */
export function trapTab(event: ReactKeyboardEvent, panel: HTMLElement): void {
	if (event.key !== "Tab") return;

	const focusable = listFocusable(panel);
	if (focusable.length === 0) {
		event.preventDefault();
		panel.focus();
		return;
	}

	const first = focusable[0];
	const last = focusable[focusable.length - 1];
	const current = document.activeElement;
	const onFirst = event.shiftKey && (current === first || !panel.contains(current));
	const onLast = !event.shiftKey && current === last;
	if (!onFirst && !onLast) return;

	event.preventDefault();
	(onFirst ? last : first)?.focus();
}

type ShortcutOwner = {
	getAnchor: () => HTMLElement | null;
	readonly shortcut: string;
	isOpen: () => boolean;
	toggle: () => void;
};

const shortcutOwners: Array<ShortcutOwner> = [];
let shortcutListening = false;

/** Open owner wins. Otherwise the mounted palette nearest the top of the viewport. */
function pickShortcutOwner(key: string): ShortcutOwner | undefined {
	let fallback: ShortcutOwner | undefined;
	let closest: ShortcutOwner | undefined;
	let closestDistance = Number.POSITIVE_INFINITY;

	for (const owner of shortcutOwners) {
		if (owner.shortcut !== key) continue;
		if (owner.isOpen()) return owner;
		fallback ??= owner;
		const top = owner.getAnchor()?.getBoundingClientRect().top;
		if (top === undefined || top >= window.innerHeight || top < -window.innerHeight * 0.25) continue;
		const distance = Math.abs(top);
		if (distance >= closestDistance) continue;
		closest = owner;
		closestDistance = distance;
	}

	return closest ?? fallback;
}

function onShortcutKey(event: KeyboardEvent): void {
	if (event.repeat || event.altKey || !(event.metaKey || event.ctrlKey)) return;
	const key = event.key.toLowerCase();
	if (key.length !== 1) return;

	const owner = pickShortcutOwner(key);
	if (!owner) return;
	event.preventDefault();
	owner.toggle();
}

export function registerShortcutOwner(owner: ShortcutOwner): () => void {
	shortcutOwners.push(owner);
	if (!shortcutListening) {
		window.addEventListener("keydown", onShortcutKey);
		shortcutListening = true;
	}
	return () => {
		const index = shortcutOwners.indexOf(owner);
		if (index !== -1) shortcutOwners.splice(index, 1);
		if (shortcutOwners.length === 0 && shortcutListening) {
			window.removeEventListener("keydown", onShortcutKey);
			shortcutListening = false;
		}
	};
}

/** `needle` and `hay` are already lowercase. */
export function fuzzyIncludes(needle: string, hay: string): boolean {
	if (needle.length === 0) return true;
	let index = 0;
	for (const character of hay) {
		if (character === needle[index]) index += 1;
		if (index === needle.length) return true;
	}
	return false;
}

export function searchText(item: CommandItem): string {
	return `${item.label}\n${item.group ?? ""}\n${item.keywords?.join("\n") ?? ""}`.toLowerCase();
}

export function edgeIndex(items: Array<CommandItem>, end: boolean): number {
	if (items.length === 0) return 0;
	const start = end ? items.length - 1 : 0;
	const direction = end ? -1 : 1;
	for (let index = start; index >= 0 && index < items.length; index += direction) if (!items[index]?.disabled) return index;
	return start;
}

export function stepIndex(items: Array<CommandItem>, from: number, direction: 1 | -1): number {
	if (items.length === 0) return 0;
	let index = from;
	for (let count = 0; count < items.length; count++) {
		const next = direction === 1 ? index + 1 : index - 1;
		if (next < 0 || next >= items.length) return from;
		index = next;
		if (!items[index]?.disabled) return index;
	}
	return from;
}

export function nearestEnabled(items: Array<CommandItem>, index: number): number {
	if (items.length === 0) return 0;
	const clamped = Math.min(Math.max(index, 0), items.length - 1);
	if (!items[clamped]?.disabled) return clamped;

	for (let offset = 1; offset < items.length; offset++) {
		const next = clamped + offset;
		const previous = clamped - offset;
		if (next < items.length && !items[next]?.disabled) return next;
		if (previous >= 0 && !items[previous]?.disabled) return previous;
	}
	return clamped;
}

/** Same breakpoint as the dialog: a bottom sheet below `lg`, locked for the open session. */
export function useDrawerShell(active: boolean): boolean {
	const subscribe = useCallback((onChange: () => void) => (active ? subscribeToMediaQuery(MEDIA_QUERIES.DRAWER, onChange) : () => {}), [active]);
	const getSnapshot = useCallback(() => (active ? getMediaQuerySnapshot(MEDIA_QUERIES.DRAWER) : false), [active]);
	const isDrawerViewport = useSyncExternalStore(subscribe, getSnapshot, getDrawerLayoutServerSnapshot);
	const [locked, setLocked] = useState<boolean | null>(null);

	if (active && locked === null) setLocked(isDrawerViewport);
	if (!active && locked !== null) setLocked(null);

	return locked ?? isDrawerViewport;
}
