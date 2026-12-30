import { useId, useRef, useMemo, useState, useEffect, useCallback, useEffectEvent, useLayoutEffect, useSyncExternalStore } from "react";
import { useDragControls, useReducedMotion, type PanInfo } from "motion/react";
import { useCommandPaletteSession } from "./useCommandPaletteSession.ts";
import { useScrollLock } from "@base-ui/utils/useScrollLock";
import {
	panelOpenPose,
	drawerOpenPose,
	panelClosedPose,
	panelTransition,
	drawerClosedPose,
	backdropTransition,
	highlightTransition,
	FILTER_MOTION_LIMIT,
	filterFadeTransition,
	filterLayoutTransition,
	type CommandPaletteAnimation,
	type CommandPaletteBackdrop,
} from "./motion.ts";
import {
	trapTab,
	stepIndex,
	edgeIndex,
	searchText,
	fuzzyIncludes,
	listFocusable,
	useDrawerShell,
	nearestEnabled,
	type CommandItem,
	registerShortcutOwner,
	type CommandPaletteWidth,
} from "./utils.ts";

import type { ReactNode, PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

export type UseCommandPaletteArgs = {
	filter?: (item: CommandItem, query: string) => boolean;
	search?: (query: string) => ReadonlyArray<CommandItem>;
	onOpenChange?: (open: boolean) => void;
	animation?: CommandPaletteAnimation;
	backdrop?: CommandPaletteBackdrop;
	width?: CommandPaletteWidth;
	countLabel?: (count: number) => string;
	drawerHint?: string;
	closeHint?: string | false;
	items: Array<CommandItem>;
	shortcut?: string | false;
	emptyMessage?: ReactNode;
	closeOnSelect?: boolean;
	listClassName?: string;
	placeholder?: string;
	className?: string;
	listLabel?: string;
	header?: ReactNode;
	footer?: ReactNode;
	open?: boolean;
	label?: string;
};

function countCommands(count: number): string {
	return `${String(count)} ${count === 1 ? "command" : "commands"}`;
}

export default function useCommandPalette(props: UseCommandPaletteArgs) {
	const {
		placeholder = "Type a command or search…",
		emptyMessage = "No results found.",
		label = "Command palette",
		listLabel = "Commands",
		drawerHint = "Drag the handle down to dismiss, or press Escape.",
		countLabel = countCommands,
		closeOnSelect = true,
		open: controlledOpen,
		animation = "snappy",
		closeHint = "ESC",
		backdrop = "blur",
		shortcut = "k",
		listClassName,
		width = "md",
		onOpenChange,
		className,
		filter,
		search,
		header,
		footer,
		items,
	} = props;

	const openRef = useRef<boolean>(false);
	const shortcutRef = useRef<string>("");
	const listRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const anchorRef = useRef<HTMLSpanElement>(null);
	const setOpenRef = useRef<(next: boolean) => void>(() => {});

	const [internalOpen, setInternalOpen] = useState<boolean>(false);

	const uid = useId();
	const dragControls = useDragControls();
	const reduce = Boolean(useReducedMotion());

	const mounted = useSyncExternalStore(
		() => () => {},
		() => true,
		() => false,
	);

	const controlled = controlledOpen !== undefined;
	const still = reduce || animation === "none";
	const open = controlled ? controlledOpen : internalOpen;
	const layoutRows = !still && items.length <= FILTER_MOTION_LIMIT;
	const shortcutKey = shortcut === false ? "" : shortcut.toLowerCase();
	const { query, setQuery, active, setActive, present, setPresent, clipList } = useCommandPaletteSession(open, layoutRows);

	const isDrawer = useDrawerShell(open || present);

	const setOpen = useCallback(
		(next: boolean): void => {
			if (!controlled) setInternalOpen(next);
			onOpenChange?.(next);
		},
		[controlled, onOpenChange],
	);

	const panelClosed = useMemo(() => (isDrawer ? drawerClosedPose(reduce) : panelClosedPose(animation, reduce)), [animation, isDrawer, reduce]);
	const panelEnter = useMemo(() => panelTransition(animation, true, reduce, isDrawer), [animation, isDrawer, reduce]);
	const panelExit = useMemo(() => panelTransition(animation, false, reduce, isDrawer), [animation, isDrawer, reduce]);
	const panelOpen = useMemo(() => (isDrawer ? drawerOpenPose() : panelOpenPose(animation)), [animation, isDrawer]);
	const searchable = useMemo(() => items.map((item) => ({ item, text: searchText(item) })), [items]);
	const backdropEnter = useMemo(() => backdropTransition(true, reduce), [reduce]);
	const backdropExit = useMemo(() => backdropTransition(false, reduce), [reduce]);
	const filterEnter = useMemo(() => filterFadeTransition(still, true), [still]);
	const filterExit = useMemo(() => filterFadeTransition(still, false), [still]);
	const filterLayout = useMemo(() => filterLayoutTransition(still), [still]);
	const highlightEnter = useMemo(() => highlightTransition(still), [still]);
	const filtered = useMemo(() => {
		if (!query) return items;
		const needle = query.toLowerCase();
		const matched = filter ? items.filter((item) => filter(item, query)) : searchable.flatMap(({ item, text }) => (fuzzyIncludes(needle, text) ? [item] : []));
		const found = search?.(query) ?? [];
		return matched.some(({ label: name }) => name.toLowerCase().startsWith(needle)) ? [...matched, ...found] : [...found, ...matched];
	}, [filter, items, query, search, searchable]);
	const hasIcons = useMemo(() => items.some((item) => item.icon), [items]);
	const grouped = useMemo(() => {
		const map = new Map<string, Array<{ item: CommandItem; index: number }>>();
		filtered.forEach((item, index) => {
			const group = item.group ?? "Results";
			const groupItems = map.get(group) ?? [];
			groupItems.push({ item, index });
			map.set(group, groupItems);
		});
		return Array.from(map.entries());
	}, [filtered]);
	const activeIndex = nearestEnabled(filtered, active);
	const motionRows = layoutRows || (!still && query.length > 0 && filtered.length <= FILTER_MOTION_LIMIT);
	const filtering = motionRows && query.length > 0;

	function selectItem(item: CommandItem): void {
		if (item.disabled) return;
		if (closeOnSelect) setOpen(false);
		item.onSelect();
	}

	function onKeyDown(event: ReactKeyboardEvent): void {
		if (event.nativeEvent.isComposing) return;
		const panel = panelRef.current;
		if (panel) trapTab(event, panel);
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActive(stepIndex(filtered, activeIndex, 1));
			return;
		}
		if (event.key === "ArrowUp") {
			event.preventDefault();
			setActive(stepIndex(filtered, activeIndex, -1));
			return;
		}
		if (event.key === "Home") {
			event.preventDefault();
			setActive(edgeIndex(filtered, false));
			return;
		}
		if (event.key === "End") {
			event.preventDefault();
			setActive(edgeIndex(filtered, true));
			return;
		}
		if (event.key !== "Enter") return;
		event.preventDefault();
		const item = filtered[activeIndex];
		if (item) selectItem(item);
	}

	function updateQuery(value: string): void {
		setQuery(value);
		setActive(0);
	}

	function finishExit(): void {
		if (!openRef.current) setPresent(false);
	}

	function onDrawerDragEnd(_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo): void {
		if (info.offset.y > 60 || info.velocity.y > 400) setOpen(false);
	}

	function startDrawerDrag(event: ReactPointerEvent<HTMLDivElement>): void {
		event.preventDefault();
		dragControls.start(event);
	}

	const dismissOnEscape = useEffectEvent((): void => {
		setOpen(false);
	});

	useLayoutEffect(() => {
		openRef.current = open;
		setOpenRef.current = setOpen;
		shortcutRef.current = shortcutKey;
	}, [open, setOpen, shortcutKey]);

	useEffect(() => {
		if (shortcut === false) return;
		return registerShortcutOwner({
			get shortcut() {
				return shortcutRef.current;
			},
			isOpen: () => openRef.current,
			toggle: () => setOpenRef.current(!openRef.current),
			getAnchor: () => anchorRef.current,
		});
	}, [shortcut]);

	useEffect(() => {
		if (!open) return;
		function onEscape(event: KeyboardEvent): void {
			if (event.key !== "Escape" || event.isComposing) return;
			event.preventDefault();
			dismissOnEscape();
		}
		window.addEventListener("keydown", onEscape);
		return () => window.removeEventListener("keydown", onEscape);
	}, [open]);

	useEffect(() => {
		if (!open) return;
		requestAnimationFrame(() => inputRef.current?.focus());
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const panel = panelRef.current;
		if (!panel) return;

		const previous = document.activeElement instanceof HTMLElement && !panel.contains(document.activeElement) ? document.activeElement : null;

		function pullFocusBack(event: FocusEvent): void {
			const root = panelRef.current;
			if (!root) return;
			const next = event.target;
			if (!(next instanceof Node) || root.contains(next)) return;
			const first = listFocusable(root)[0];
			(first ?? root).focus();
		}

		document.addEventListener("focusin", pullFocusBack);
		return () => {
			document.removeEventListener("focusin", pullFocusBack);
			if (previous?.isConnected) previous.focus();
		};
	}, [open]);

	useScrollLock(open);

	useLayoutEffect(() => {
		if (!open) return;
		listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
	}, [activeIndex, open]);

	return {
		mounted,
		present,
		anchorRef,
		open,
		uid,
		label,
		listLabel,
		placeholder,
		countLabel,
		drawerHint,
		closeHint,
		query,
		width,
		className,
		listClassName,
		header,
		footer,
		emptyMessage,
		backdrop,
		animation,
		isDrawer,
		reduce,
		still,
		clipList,
		layoutRows,
		motionRows,
		filtering,
		hasIcons,
		filtered,
		grouped,
		activeIndex,
		inputRef,
		listRef,
		panelRef,
		dragControls,
		panelOpen,
		panelClosed,
		panelEnter,
		panelExit,
		backdropEnter,
		backdropExit,
		filterLayout,
		filterEnter,
		filterExit,
		highlightEnter,
		setOpen,
		onKeyDown,
		onDrawerDragEnd,
		finishExit,
		startDrawerDrag,
		updateQuery,
		selectItem,
		setActive,
	};
}
