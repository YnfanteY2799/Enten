import { useCallback, useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { TRANSFER_DETAIL_SLOT } from "./flyoutSlots.ts";
import { isWidthSettled } from "./collapse.ts";
import { MS } from "./motion.ts";
import { parentOf, visibleRowIds } from "./navTree.ts";

import type { MotionValue } from "motion/react";
import type { FlyoutState } from "./sidebar-types.ts";
import type { SidebarItemDef } from "@/types/nav.ts";

type Options = {
	items: ReadonlyArray<SidebarItemDef>;
	collapsed: boolean;
	/** Live sidebar width: cards wait until the rail has stopped moving. */
	width: MotionValue<number>;
	activeId: string;
	/** Active child row, when the route matches one; focus follows it while its group is open. */
	activeChildId?: string;
	/** Open parents; their children join the arrow-key order while expanded. */
	openIds: ReadonlyArray<string>;
	/** Opens or closes a parent's child rows (ArrowRight / ArrowLeft while expanded). */
	onOpenChange: (id: string, open: boolean) => void;
	reduce: boolean;
};

type RailFlyoutApi = {
	focusId: string;
	flyout: FlyoutState;
	flyoutInstant: boolean;
	cancelTimers: () => void;
	setFocusId: (id: string) => void;
	onHoverOpen: (id: string) => void;
	closeFlyout: (delay?: number) => void;
	readoutRef: RefObject<HTMLAnchorElement | null>;
	itemRefs: RefObject<Map<string, HTMLAnchorElement>>;
	openFlyout: (id: string, immediate?: boolean) => void;
	/** Close the card and put focus back on the tile it belongs to. */
	returnToTile: () => void;
	setItemRef: (id: string, el: HTMLAnchorElement | null) => void;
	onItemKey: (id: string) => (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

/**
 * Collapsed-rail flyout timing, keyboard navigation, and item refs.
 * First open waits `MS.firstFlyoutDelay`; a short "train" window lets
 * adjacent icons open immediately so a fast swipe across the rail feels connected.
 */
export default function useRailFlyout({ items, width, collapsed, reduce, activeId, activeChildId, openIds, onOpenChange }: Options): RailFlyoutApi {
	// Refs
	const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const trainTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const itemRefs = useRef(new Map<string, HTMLAnchorElement>());
	const readoutRef = useRef<HTMLAnchorElement>(null);
	const generation = useRef<number>(0);
	const trainRef = useRef(false);

	// State
	const [flyout, setFlyout] = useState<FlyoutState>(null);
	const [focusId, setFocusId] = useState<string>(() => (items.some((item) => item.id === activeId) ? activeId : (items[0]?.id ?? activeId)));
	const [flyoutInstant, setFlyoutInstant] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const order: Array<string> = visibleRowIds(items, openIds, collapsed);
	// A hidden child (closed group, collapsed rail) hands the tab stop to its parent.
	const tabStop = order.includes(focusId) ? focusId : (parentOf(items, focusId)?.id ?? order[0] ?? focusId);

	// Memoized Functions
	const isNavItem = useEffectEvent((id: string): boolean => items.some((item) => item.id === id || item.children?.some((child) => child.id === id) === true));

	const setItemRef = useCallback((id: string, el: HTMLAnchorElement | null): void => {
		if (el) itemRefs.current.set(id, el);
		else itemRefs.current.delete(id);
	}, []);

	const cancelTimers = useCallback((): void => {
		clearTimeout(closeTimer.current);
		clearTimeout(openTimer.current);
	}, []);

	const markTrain = useCallback((): void => {
		trainRef.current = true;
		clearTimeout(trainTimer.current);
		trainTimer.current = setTimeout((): void => {
			trainRef.current = false;
		}, MS.flyoutTrainMs);
	}, []);

	const openFlyout = useCallback(
		(id: string, immediate: boolean = false): void => {
			if (!collapsed || !isWidthSettled(width.get(), true)) return;
			const run = (): void => {
				const detail = id === "transfer-detail";
				const el = detail ? readoutRef.current : (itemRefs.current.get(id) ?? (id === "downloads" ? readoutRef.current : null));
				const source = items.find((entry) => entry.id === (detail ? "downloads" : id));
				const item = source
					? detail
						? { ...source, id: "transfer-detail", label: t("sidebar.transfers.title"), kanji: "転送", flyout: TRANSFER_DETAIL_SLOT }
						: source
					: undefined;
				if (!el || !item) return;
				const r = el.getBoundingClientRect();
				const top = Math.max(12, Math.min(r.top, window.innerHeight - (detail ? 420 : 280 + 36 * (item.children?.length ?? 0))));
				generation.current += 1;
				setFlyoutInstant(immediate || reduce);
				setFlyout({ item, top, left: r.right + 10, originX: r.left + r.width / 2, originY: r.top + r.height / 2, generation: generation.current });
				markTrain();
			};
			cancelTimers();
			if (immediate || reduce || trainRef.current) run();
			else openTimer.current = setTimeout(run, MS.firstFlyoutDelay);
		},
		[width, collapsed, items, reduce, cancelTimers, markTrain, t],
	);

	const closeFlyout = useCallback(
		(delay: number = MS.flyoutCloseDelay): void => {
			clearTimeout(openTimer.current);
			clearTimeout(closeTimer.current);
			closeTimer.current = setTimeout((): void => {
				setFlyout(null);
				markTrain();
			}, delay);
		},
		[markTrain],
	);

	// Functions
	function focusItem(id: string | undefined): void {
		if (id === undefined) return;
		setFocusId(id);
		itemRefs.current.get(id)?.focus();
	}

	/** The card mounts a beat after it opens (its chunk is lazy), so wait for its first child link. */
	function focusFirstChild(id: string): void {
		let tries = 0;
		function look(): void {
			const first = document.querySelector<HTMLElement>(`[data-flyout='${id}'] [data-flyout-child]`);
			tries += 1;
			if (first) first.focus();
			else if (tries < 60) requestAnimationFrame(look);
		}
		requestAnimationFrame(look);
	}

	/** Tile first, then close: focusing the tile re-opens its card, so the close has to come last. */
	function returnToTile(): void {
		const id = flyout?.item.id;
		if (id !== undefined) itemRefs.current.get(id)?.focus();
		cancelTimers();
		setFlyout(null);
	}

	function moveFocus(from: string, dir: 1 | -1): void {
		focusItem(order[(order.indexOf(from) + dir + order.length) % order.length]);
	}

	/** Expanded tree keys: Right opens a group, then steps into its first child; Left steps back to the parent, then closes it. */
	function onTreeKey(id: string, key: "ArrowRight" | "ArrowLeft"): boolean {
		const item = items.find((entry) => entry.id === id);
		const first = item?.children?.[0];
		if (key === "ArrowRight") {
			if (!item || !first) return false;
			if (openIds.includes(id)) focusItem(first.id);
			else onOpenChange(id, true);
			return true;
		}
		const parent = parentOf(items, id);
		if (parent) focusItem(parent.id);
		else if (openIds.includes(id)) onOpenChange(id, false);
		else return false;
		return true;
	}

	function onItemKey(id: string): (e: KeyboardEvent<HTMLAnchorElement>) => void {
		return (e: KeyboardEvent<HTMLAnchorElement>): void => {
			if (e.key === "ArrowDown" || e.key === "ArrowUp") {
				e.preventDefault();
				moveFocus(id, e.key === "ArrowDown" ? 1 : -1);
			} else if (e.key === "Home") {
				e.preventDefault();
				focusItem(order[0]);
			} else if (e.key === "End") {
				e.preventDefault();
				focusItem(order[order.length - 1]);
			} else if (e.key === "ArrowRight" && collapsed) {
				e.preventDefault();
				openFlyout(id, true);
				if ((items.find((entry) => entry.id === id)?.children?.length ?? 0) > 0) focusFirstChild(id);
			} else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !collapsed) {
				if (onTreeKey(id, e.key)) e.preventDefault();
			} else if (e.key === "Escape") {
				setFlyout(null);
			}
		};
	}

	function onHoverOpen(id: string): void {
		if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
		openFlyout(id);
	}

	function clearFlyoutTimers(): () => void {
		return (): void => {
			cancelTimers();
			clearTimeout(trainTimer.current);
		};
	}

	// Effects
	useEffect(clearFlyoutTimers, [cancelTimers]);
	/** Keep the roving tab stop on the active row after a route change (pages outside the nav leave it where it is). */
	useEffect(() => {
		const target = activeChildId ?? activeId;
		if (isNavItem(target)) setFocusId(target);
	}, [activeId, activeChildId]);

	return {
		flyout: collapsed ? flyout : null,
		flyoutInstant,
		focusId: tabStop,
		setFocusId,
		setItemRef,
		itemRefs,
		readoutRef,
		openFlyout,
		returnToTile,
		closeFlyout,
		cancelTimers,
		onItemKey,
		onHoverOpen,
	};
}
