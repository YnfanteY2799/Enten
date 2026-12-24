import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTooltipFloating } from "@/components/ui/animated/overlay/tooltip/parts/useTooltipFloating.ts";
import { useReducedMotion } from "motion/react";
import {
	entryEquals,
	toPlacement,
	resolveAlign,
	resolveFollowAxis,
	resolveTooltipMotion,
	DEFAULT_TOOLTIP_PRESET,
} from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";

import type { Entry, Morph, TooltipContextValue, TooltipProviderProps, TooltipResolvedAlign } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
import type { FocusEvent } from "react";

export function useTooltipController(props: TooltipProviderProps) {
	const {
		delay = 300,
		zIndex = 50,
		side = "top",
		tipClassName,
		onOpenChange,
		open: openProp,
		sideOffset = 8,
		skipDelay = 300,
		closeDelay = 80,
		portalContainer,
		align = "auto",
		showArrow = true,
		hoverBridge = true,
		defaultOpen = null,
		followCursor = false,
		preset = DEFAULT_TOOLTIP_PRESET,
	} = props;

	const isControlled = openProp !== undefined;
	const initialAlign: TooltipResolvedAlign = align === "auto" ? "center" : align;

	const skipDelayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const openTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const triggerElsRef = useRef<Map<string, HTMLElement | null>>(new Map());
	const labelElsRef = useRef<Map<string, HTMLElement | null>>(new Map());
	const entriesRef = useRef<Map<string, Entry>>(new Map());
	const arrowRef = useRef<SVGSVGElement | null>(null);
	const sideOffsetRef = useRef<number>(sideOffset);
	const activeRef = useRef<string | null>(null);
	const exitIdRef = useRef<string | null>(null);
	const isExitingRef = useRef<boolean>(false);
	const orderRef = useRef<Array<string>>([]);
	const warmRef = useRef<boolean>(false);
	const onOpenChangeRef = useRef(onOpenChange);
	const defaultOpenRef = useRef<string | null>(isControlled ? null : defaultOpen);

	const [entries, setEntries] = useState<Array<Entry>>([]);
	const [exitId, setExitId] = useState<string | null>(null);
	const [isExiting, setIsExiting] = useState<boolean>(false);
	const [isEntering, setIsEntering] = useState<boolean>(true);
	const [activeAlign, setActiveAlign] = useState<TooltipResolvedAlign>(initialAlign);
	const [morph, setMorph] = useState<Morph>({ x: 0, width: 0, height: 0 });
	const [activePlacement, setActivePlacement] = useState(() => toPlacement(side, initialAlign));
	const [uncontrolledActive, setActive] = useState<string | null>(() => (isControlled ? (openProp ?? null) : defaultOpen));
	const [prevControlledOpen, setPrevControlledOpen] = useState<string | null>(isControlled ? (openProp ?? null) : null);
	const active = isControlled ? (openProp ?? null) : uncontrolledActive;

	// Close edge during render so the exiting tip stays mounted. The layout effect only syncs refs and timers.
	if (isControlled && active !== prevControlledOpen) {
		setPrevControlledOpen(active);
		if (active === null && prevControlledOpen !== null) {
			setExitId(prevControlledOpen);
			setIsExiting(true);
		}
	}

	const reduceMotion = Boolean(useReducedMotion());

	const liveEntry = active !== null ? entries.find((entry) => entry.id === active) : undefined;
	const followAxis = resolveFollowAxis(liveEntry?.followCursor ?? followCursor);
	const interactiveOpen = liveEntry?.interactive === true;

	const { refs, floatingStyles, context, update, isPositioned, resolvedPlacement, getFloatingProps } = useTooltipFloating({
		active,
		isExiting,
		placement: activePlacement,
		showArrow,
		followAxis,
		arrowRef,
		sideOffsetRef,
	});

	const clearOpenScheduled = useCallback((): void => {
		if (openTimeoutRef.current === null) return;
		clearTimeout(openTimeoutRef.current);
		openTimeoutRef.current = null;
	}, []);

	const clearCloseScheduled = useCallback((): void => {
		if (closeTimeoutRef.current === null) return;
		clearTimeout(closeTimeoutRef.current);
		closeTimeoutRef.current = null;
	}, []);

	const clearSkipDelayScheduled = useCallback((): void => {
		if (skipDelayTimeoutRef.current === null) return;
		clearTimeout(skipDelayTimeoutRef.current);
		skipDelayTimeoutRef.current = null;
	}, []);

	const markCold = useCallback((): void => {
		warmRef.current = false;
		skipDelayTimeoutRef.current = null;
	}, []);

	const armSkipDelayWindow = useCallback((): void => {
		clearSkipDelayScheduled();
		if (skipDelay <= 0) {
			markCold();
			return;
		}
		skipDelayTimeoutRef.current = setTimeout(markCold, skipDelay);
	}, [clearSkipDelayScheduled, markCold, skipDelay]);

	const syncEntries = useCallback((): void => {
		setEntries(orderRef.current.map((id) => entriesRef.current.get(id)).filter((entry): entry is Entry => entry !== undefined));
	}, []);

	const readMorph = useCallback((id: string): Morph | null => {
		const label = labelElsRef.current.get(id);
		return !label ? null : { x: -label.offsetLeft, width: label.offsetWidth, height: label.offsetHeight };
	}, []);

	const register = useCallback(
		(entry: Entry): void => {
			const prev = entriesRef.current.get(entry.id);
			if (prev === undefined) orderRef.current.push(entry.id);
			else if (entryEquals(prev, entry)) return;
			entriesRef.current.set(entry.id, entry);
			syncEntries();
		},
		[syncEntries],
	);

	const unregister = useCallback(
		(id: string): void => {
			if (!entriesRef.current.has(id)) return;
			orderRef.current = orderRef.current.filter((entryId) => entryId !== id);
			entriesRef.current.delete(id);
			syncEntries();
		},
		[syncEntries],
	);

	const setTriggerEl = useCallback((id: string, el: HTMLElement | null): void => {
		if (el === null) triggerElsRef.current.delete(id);
		else triggerElsRef.current.set(id, el);
	}, []);

	const setLabelEl = useCallback((id: string, el: HTMLElement | null): void => {
		if (el === null) labelElsRef.current.delete(id);
		else labelElsRef.current.set(id, el);
	}, []);

	const cancelExit = useCallback((): void => {
		if (!isExitingRef.current) return;
		isExitingRef.current = false;
		exitIdRef.current = null;
		setIsExiting(false);
		setExitId(null);
	}, []);

	const finishExit = useCallback((): void => {
		if (activeRef.current !== null || !isExitingRef.current) return;
		isExitingRef.current = false;
		exitIdRef.current = null;
		setIsExiting(false);
		setExitId(null);
		setMorph({ x: 0, width: 0, height: 0 });
		setIsEntering(true);
		armSkipDelayWindow();
	}, [armSkipDelayWindow]);

	const commitOpen = useCallback(
		(id: string, next: Morph): void => {
			cancelExit();
			activeRef.current = id;
			warmRef.current = true;
			setMorph(next);
			setActive(id);
			onOpenChangeRef.current?.(id);
			update();
		},
		[cancelExit, update],
	);

	const hide = useCallback((): void => {
		clearOpenScheduled();
		clearCloseScheduled();
		const wasOpen = activeRef.current !== null;
		if (!wasOpen) {
			if (isExitingRef.current) return;
			setMorph({ x: 0, width: 0, height: 0 });
			setIsEntering(true);
			return;
		}
		exitIdRef.current = activeRef.current;
		setExitId(activeRef.current);
		activeRef.current = null;
		setActive(null);
		isExitingRef.current = true;
		setIsExiting(true);
		onOpenChangeRef.current?.(null);
	}, [clearCloseScheduled, clearOpenScheduled]);

	const cancelHide = useCallback((): void => {
		clearCloseScheduled();
	}, [clearCloseScheduled]);

	const scheduleHide = useCallback((): void => {
		clearCloseScheduled();
		closeTimeoutRef.current = setTimeout(() => hide(), closeDelay);
	}, [clearCloseScheduled, closeDelay, hide]);

	const show = useCallback(
		(id: string): void => {
			clearCloseScheduled();
			clearSkipDelayScheduled();
			const trigger = triggerElsRef.current.get(id);
			const entry = entriesRef.current.get(id);
			if (!trigger) return;

			const nextSide = entry?.side ?? side;
			const nextAlign = resolveAlign(entry?.align ?? align, nextSide, trigger);
			sideOffsetRef.current = entry?.sideOffset ?? sideOffset;
			setActivePlacement(toPlacement(nextSide, nextAlign));
			setActiveAlign(nextAlign);

			refs.setReference(trigger);

			const apply = (): void => {
				const next = readMorph(id);
				if (!next) return;
				commitOpen(id, next);
			};

			const cancelingExit = isExitingRef.current;
			const hopping = cancelingExit || (activeRef.current !== null && activeRef.current !== id);
			const alreadyOpen = activeRef.current === id;
			const skipOpenDelay = hopping || alreadyOpen || warmRef.current || reduceMotion || delay <= 0;

			if (hopping || alreadyOpen) {
				clearOpenScheduled();
				setIsEntering(false);
				apply();
				return;
			}

			clearOpenScheduled();
			setIsEntering(true);
			if (skipOpenDelay) {
				apply();
				return;
			}
			openTimeoutRef.current = setTimeout(apply, delay);
		},
		[align, clearCloseScheduled, clearOpenScheduled, clearSkipDelayScheduled, commitOpen, delay, readMorph, reduceMotion, refs, side, sideOffset],
	);

	const applyControlledOpen = useEffectEvent((nextId: string, prevId: string | null): void => {
		const trigger = triggerElsRef.current.get(nextId);
		const entry = entriesRef.current.get(nextId);
		if (!trigger) return;
		const nextSide = entry?.side ?? side;
		const nextAlign = resolveAlign(entry?.align ?? align, nextSide, trigger);
		sideOffsetRef.current = entry?.sideOffset ?? sideOffset;
		setActivePlacement(toPlacement(nextSide, nextAlign));
		setActiveAlign(nextAlign);
		refs.setReference(trigger);
		warmRef.current = true;
		const next = readMorph(nextId);
		if (next !== null) setMorph(next);
		const wasMounted = prevId !== null || isExitingRef.current;
		cancelExit();
		setIsEntering(!wasMounted);
		update();
	});

	const motion = useMemo(() => resolveTooltipMotion(preset, reduceMotion), [preset, reduceMotion]);
	const contextValue = useMemo<TooltipContextValue>(
		() => ({ delay, reduceMotion, activeId: active, register, unregister, setTriggerEl, setLabelEl, show, hide, scheduleHide, cancelHide }),
		[active, delay, reduceMotion, register, unregister, setTriggerEl, setLabelEl, show, hide, scheduleHide, cancelHide],
	);

	function handleTipBlurCapture(event: FocusEvent<HTMLElement>): void {
		const tipInteractive = liveEntry?.interactive === true || interactiveOpen;
		if (!tipInteractive) return;
		const next = event.relatedTarget;
		if (next instanceof Node) {
			if (event.currentTarget.contains(next)) return;
			const trigger = active !== null ? triggerElsRef.current.get(active) : null;
			if (trigger?.contains(next)) return;
		}
		scheduleHide();
	}

	useEffect(
		() => () => {
			clearOpenScheduled();
			clearCloseScheduled();
			clearSkipDelayScheduled();
		},
		[clearCloseScheduled, clearOpenScheduled, clearSkipDelayScheduled],
	);

	useEffect(() => {
		if (active === null && !isExiting) return;
		const onKeyDown = (e: KeyboardEvent): void => {
			if (e.key === "Escape") hide();
		};
		const onViewportDismiss = (event: Event): void => {
			if (interactiveOpen) {
				const floating = refs.floating.current;
				if (floating !== null && event.target instanceof Node && floating.contains(event.target)) return;
			}
			hide();
		};
		window.addEventListener("keydown", onKeyDown, true);
		window.addEventListener("scroll", onViewportDismiss, true);
		window.addEventListener("resize", onViewportDismiss, true);
		return () => {
			window.removeEventListener("keydown", onKeyDown, true);
			window.removeEventListener("scroll", onViewportDismiss, true);
			window.removeEventListener("resize", onViewportDismiss, true);
		};
	}, [active, hide, interactiveOpen, isExiting, refs.floating]);

	useLayoutEffect(() => {
		sideOffsetRef.current = sideOffset;
		onOpenChangeRef.current = onOpenChange;
	}, [sideOffset, onOpenChange]);

	useLayoutEffect(() => {
		if (!isControlled) return;
		const nextId = openProp ?? null;
		const prevId = activeRef.current ?? exitIdRef.current;
		if (nextId === null) {
			clearOpenScheduled();
			if (activeRef.current !== null) {
				exitIdRef.current = activeRef.current;
				activeRef.current = null;
				isExitingRef.current = true;
			}
			return;
		}
		activeRef.current = nextId;
		applyControlledOpen(nextId, prevId);
	}, [clearOpenScheduled, isControlled, openProp]);

	useLayoutEffect(() => {
		if (!isControlled) return;
		const nextId = openProp ?? null;
		if (nextId === null) return;
		if (activeRef.current !== nextId) return;
		if (!entries.some((entry) => entry.id === nextId)) return;
		applyControlledOpen(nextId, nextId);
	}, [entries, isControlled, openProp]);

	useLayoutEffect(() => {
		if (isControlled) return;
		const id = defaultOpenRef.current;
		if (id === null) return;
		if (!entries.some((entry) => entry.id === id)) return;
		defaultOpenRef.current = null;
		show(id);
	}, [entries, isControlled, show]);

	useLayoutEffect(() => {
		if (active === null) return;
		if (!entries.some((entry) => entry.id === active)) return;
		const trigger = triggerElsRef.current.get(active);
		if (!trigger) return;
		refs.setReference(trigger);
		update();

		const frame = requestAnimationFrame((): void => {
			const next = readMorph(active);
			if (next === null) return;
			setMorph((prev) => (next.width !== prev.width || next.height !== prev.height || next.x !== prev.x ? next : prev));
		});
		return (): void => cancelAnimationFrame(frame);
	}, [active, entries, readMorph, refs, update]);

	return {
		contextValue,
		entries,
		setLabelEl,
		portalContainer,
		zIndex,
		tipClassName,
		showArrow,
		hoverBridge,
		sideOffset,
		active,
		exitId,
		isExiting,
		isEntering,
		setIsEntering,
		activeAlign,
		morph,
		followAxis,
		liveEntry,
		interactiveOpen,
		refs,
		floatingStyles,
		context,
		isPositioned,
		resolvedPlacement,
		getFloatingProps,
		arrowRef,
		motion,
		finishExit,
		cancelHide,
		scheduleHide,
		handleTipBlurCapture,
		isExitingRef,
	};
}
