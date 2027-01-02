import { isTabDisabled, listOrientationClass, readIndicatorBox, scrollTabIntoList, useTabs, type IndicatorBox, type TabsListProps } from "./utils.ts";
import { useEffectEvent, useLayoutEffect, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import SlidingIndicator from "./SlidingIndicator.tsx";
import StretchIndicator from "./StretchIndicator.tsx";
import { cn } from "@/utils/functions/helpers.ts";

export default function TabsList(props: TabsListProps): ReactNode {
	// Props
	const { children, className, overflow = false, "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy } = props;

	// Hooks
	const { variant, orientation, activation, setValue, setFocusedValue, listRef, value, animate, reduce, indicatorClassName } = useTabs();

	// State
	const [box, setBox] = useState<IndicatorBox | null>(null);
	/** How far the list is scrolled. The layer of the line scrolls along with the tabs, and `box` is measured from the edge that is in sight. */
	const [scrolled, setScrolled] = useState<string>("none");
	/** The tab `box` was measured on. */
	const [boxOf, setBoxOf] = useState<string>(value);

	// Constants
	const stretches = variant === "underline" && orientation === "horizontal";
	const motionOn = animate && !reduce;

	// Functions
	function measureList(): void {
		const host = listRef.current;
		if (!host) return;

		const active = host.querySelector<HTMLElement>(`[role="tab"][data-tab-value="${CSS.escape(value)}"]`);
		if (!active) return;
		const measureEl = (active.closest("[data-tabs-trigger-root]") as HTMLElement | null) ?? active;

		const next = readIndicatorBox(host, measureEl, variant, orientation);
		setBoxOf(value);
		setScrolled(host.scrollLeft === 0 && host.scrollTop === 0 ? "none" : `translate(${host.scrollLeft}px, ${host.scrollTop}px)`);
		setBox((prev) => (prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height ? prev : next));
	}

	function showSelected(): void {
		const list = listRef.current;
		const active = list?.querySelector<HTMLElement>(`[role="tab"][data-tab-value="${CSS.escape(value)}"]`);
		if (!overflow || !list || !active) return;
		scrollTabIntoList(list, (active.closest("[data-tabs-trigger-root]") as HTMLElement | null) ?? active, orientation, motionOn);
	}

	// Dependant Hooks
	const showSelectedEvent = useEffectEvent(showSelected);
	const measureListEvent = useEffectEvent(measureList);

	/**
	 * Roving tabindex — arrows/Home/End skip aria-disabled tabs.
	 * Automatic mode activates on move; manual waits for Enter/Space (or click).
	 */
	function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
		const k = event.key;

		const list = listRef.current;
		if (!list) return;

		const tabs: Array<HTMLElement> = Array.from(list.querySelectorAll('[role="tab"]'));
		const enabled = tabs.filter((tab) => !isTabDisabled(tab));
		if (enabled.length === 0) return;

		if (k === "Enter" || k === " ") {
			if (activation !== "manual") return;
			const focused = document.activeElement;
			if (!(focused instanceof HTMLElement) || focused.getAttribute("role") !== "tab") return;
			if (!list.contains(focused) || isTabDisabled(focused)) return;
			event.preventDefault();
			const nextValue = focused.dataset.tabValue;
			if (nextValue !== undefined) setValue(nextValue);
			return;
		}

		if (k === "Delete") {
			const focused = document.activeElement;
			if (!(focused instanceof HTMLElement) || focused.getAttribute("role") !== "tab") return;
			if (!list.contains(focused) || isTabDisabled(focused)) return;
			const closeBtn = focused.closest("[data-tabs-trigger-root]")?.querySelector<HTMLButtonElement>("[data-tabs-close]");
			if (!closeBtn || closeBtn.disabled) return;
			event.preventDefault();
			closeBtn.click();
			return;
		}

		const isEnd = k === "End";
		const isHome = k === "Home";
		const vertical = orientation === "vertical";

		const isArrow = vertical ? k === "ArrowUp" || k === "ArrowDown" : k === "ArrowLeft" || k === "ArrowRight";
		if (!isArrow && !isHome && !isEnd) return;

		const activeEl = document.activeElement;
		const focusedIndex = activeEl instanceof HTMLElement ? enabled.indexOf(activeEl) : -1;
		const selectedIndex = enabled.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
		const from = focusedIndex !== -1 ? focusedIndex : selectedIndex !== -1 ? selectedIndex : 0;

		let nextIndex = from;

		if (vertical) {
			if (k === "ArrowDown") nextIndex = (from + 1) % enabled.length;
			else if (k === "ArrowUp") nextIndex = (from - 1 + enabled.length) % enabled.length;
			else if (isHome) nextIndex = 0;
			else nextIndex = enabled.length - 1;
		} else {
			const rtl = getComputedStyle(list).direction === "rtl";
			const nextKey = rtl ? "ArrowLeft" : "ArrowRight";
			const prevKey = rtl ? "ArrowRight" : "ArrowLeft";
			if (k === nextKey) nextIndex = (from + 1) % enabled.length;
			else if (k === prevKey) nextIndex = (from - 1 + enabled.length) % enabled.length;
			else if (isHome) nextIndex = 0;
			else nextIndex = enabled.length - 1;
		}

		const next = enabled[nextIndex];
		if (!next) return;

		event.preventDefault();
		next.focus();
		if (activation === "manual") return;

		const nextValue = next.dataset.tabValue;
		if (nextValue !== undefined) setValue(nextValue);
	}

	/** Tabbing back into the list must land on the selected tab (APG), not the last arrow target. */
	function onBlur(event: FocusEvent<HTMLDivElement>): void {
		const list = listRef.current;
		if (!list) return;
		const next = event.relatedTarget;
		if (next instanceof Node && list.contains(next)) return;
		setFocusedValue(value);
	}

	// Effects
	/** List box alone misses trigger width shifts (close, badges) that don't change the list border-box. */
	useLayoutEffect(() => {
		const list = listRef.current;
		if (!list) return;

		/** A count that arrives late makes the tabs wider, and would leave the selected one half out of sight. */
		const resize = new ResizeObserver((): void => {
			showSelectedEvent();
			measureListEvent();
		});

		function observeTriggers(): void {
			if (!list) return;
			resize.disconnect();
			resize.observe(list);
			for (const trigger of list.querySelectorAll("[data-tabs-trigger-root]")) resize.observe(trigger);
		}

		observeTriggers();
		measureListEvent();

		const mutation = new MutationObserver(() => {
			observeTriggers();
			measureListEvent();
		});
		mutation.observe(list, { childList: true, subtree: true });

		return () => {
			resize.disconnect();
			mutation.disconnect();
		};
	}, [listRef]);

	/** Selection / chrome changes — remeasure without tearing down observers. */
	useLayoutEffect(measureList, [value, variant, orientation, listRef]);

	useLayoutEffect(showSelected, [overflow, value, listRef, motionOn, orientation]);

	return (
		<div
			ref={listRef}
			role="tablist"
			onBlur={onBlur}
			onKeyDown={onKeyDown}
			aria-label={ariaLabel}
			aria-orientation={orientation}
			aria-labelledby={ariaLabelledBy}
			onScroll={overflow ? measureList : undefined}
			className={cn(
				listOrientationClass(variant, orientation),
				overflow
					? orientation === "vertical"
						? "max-h-56 flex-nowrap overflow-x-hidden overflow-y-auto overscroll-y-contain"
						: "max-w-full min-w-0 flex-nowrap overflow-x-auto overflow-y-hidden overscroll-x-contain [--enten-focus-offset:1px]"
					: null,
				className,
			)}
		>
			{/* Clip the spring so mid-flight x/width can't inflate scrollWidth after a close. */}
			<div aria-hidden style={{ transform: scrolled }} className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
				{box && stretches ? <StretchIndicator box={box} tab={boxOf} motionOn={motionOn} className={indicatorClassName} /> : null}
				{box && !stretches ? <SlidingIndicator box={box} variant={variant} motionOn={motionOn} className={indicatorClassName} /> : null}
			</div>
			{children}
		</div>
	);
}
