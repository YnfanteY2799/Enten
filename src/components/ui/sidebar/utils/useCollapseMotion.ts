import { animate, useMotionValue, useTransform, type MotionValue } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { setShellSettling } from "./shellSettling.ts";
import {
	EXPANDED_WIDTH,
	LABEL_EXIT,
	COLLAPSED_WIDTH,
	collapseLabelFrom,
	collapseLabelDelay,
	collapseLabelTransition,
	collapseWidthTransition,
	type CollapsePreset,
} from "./collapse.ts";

type CollapseMotionValue = {
	progress: MotionValue<number>;
	width: MotionValue<number>;
	preset: CollapsePreset;
	collapsed: boolean;
	instant: boolean;
};

export const CollapseMotionContext = createContext<CollapseMotionValue | null>(null);

export function useCollapseMotion(): CollapseMotionValue {
	const ctx = useContext(CollapseMotionContext);
	if (!ctx) throw new Error("useCollapseMotion must be used within a sidebar collapse provider");
	return ctx;
}

/** Like `useCollapseMotion`, but returns `null` outside the provider. */
export function useOptionalCollapseMotion(): CollapseMotionValue | null {
	return useContext(CollapseMotionContext);
}

type ShellOpts = { width: MotionValue<number>; preset: CollapsePreset; collapsed: boolean; instant: boolean };

/**
 * Animates the shared sidebar width. The main column follows that value (position and width): see `ShellFrame`.
 */
export function useCollapseShell(opts: ShellOpts): void {
	// Args
	const { width, collapsed, instant, preset } = opts;

	// Refs
	const booted = useRef<boolean>(false);

	// Functions
	function syncShell(): (() => void) | undefined {
		const target = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
		if (!booted.current) {
			booted.current = true;
			width.set(target);
			setShellSettling(false);
			return;
		}
		if (instant) {
			width.set(target);
			setShellSettling(false);
			return;
		}
		setShellSettling(true);
		const controls = animate(width, target, collapseWidthTransition(preset, false));
		let cancelled = false;
		function release(): void {
			if (!cancelled) setShellSettling(false);
		}
		void controls.finished.then(release, release);
		return (): void => {
			cancelled = true;
			controls.stop();
		};
	}

	function releaseOnUnmount(): () => void {
		return (): void => setShellSettling(false);
	}

	// Effects
	useEffect(syncShell, [width, collapsed, instant, preset]);
	useEffect(releaseOnUnmount, []);
}

type Chrome = {
	opacity: MotionValue<number>;
	rotate: MotionValue<number>;
	skewX: MotionValue<number>;
	scale: MotionValue<number>;
	x: MotionValue<number>;
	y: MotionValue<number>;
};

/**
 * Per-item label motion that staggers in with the active entrance family. Retargetable.
 * Collapsing only fades (fast, no stagger); the entrance pose is set when the next expand starts from hidden.
 */
export function useCollapseChrome(index: number): Chrome {
	// Hooks
	const { collapsed, instant, preset } = useCollapseMotion();
	const opacity = useMotionValue<number>(collapsed ? 0 : 1);
	const rotate = useMotionValue<number>(0);
	const skewX = useMotionValue<number>(0);
	const scale = useMotionValue<number>(1);
	const x = useMotionValue<number>(0);
	const y = useMotionValue<number>(0);

	// Refs
	const shown = useRef<boolean>(!collapsed);

	// Functions
	function syncChrome(hidden: boolean): (() => void) | undefined {
		if (shown.current === !hidden) return;
		shown.current = !hidden;
		const controls: Array<{ stop: () => void }> = [];
		if (hidden) controls.push(animate(opacity, 0, instant ? { duration: 0 } : LABEL_EXIT));
		else {
			const from = collapseLabelFrom(preset, index);
			const pose = [
				[x, from.x, 0],
				[y, from.y, 0],
				[rotate, from.rotate, 0],
				[skewX, from.skewX, 0],
				[scale, from.scale, 1],
			] as const;
			if (instant) for (const [value, , rest] of [...pose, [opacity, 0, 1] as const]) value.set(rest);
			else {
				const spring = collapseLabelTransition(preset, collapseLabelDelay(preset, index));
				// Re-opened while the label was still fading: carry on from where it is, do not jump back to the pose.
				if (opacity.get() < 0.05) for (const [value, start] of pose) value.set(start);
				for (const [value, , rest] of pose) controls.push(animate(value, rest, spring));
				controls.push(animate(opacity, 1, { ...spring, bounce: 0 }));
			}
		}
		return (): void => {
			for (const control of controls) control.stop();
		};
	}

	// Effects
	// Only a toggle runs it: a palette change mid-way must not stop a label half-faded.
	const onToggle = useEffectEvent(syncChrome);
	useEffect(() => onToggle(collapsed), [collapsed]);

	return { opacity, x, y, rotate, skewX, scale };
}

/** CSS length between a rail value (progress 0) and an expanded value (progress 1); exact at both ends. */
function mixLength(rail: string, expanded: string, progress: number): string {
	if (progress <= 0) return rail;
	return progress >= 1 ? expanded : `calc(${rail} * ${String(1 - progress)} + ${expanded} * ${String(progress)})`;
}

/** A length that follows the sidebar width from its rail value to its expanded one. */
export function useRailLength(rail: string, expanded: string): MotionValue<string> {
	const { progress } = useCollapseMotion();
	return useTransform(progress, (value: number): string => mixLength(rail, expanded, value));
}

/**
 * A nav row's shape while the panel moves: the 40px rail tile grows into the full row (and back) with the
 * width, so icons, labels and the active pill never jump when `collapsed` flips.
 */
export function useRowMorph(dense: boolean): Record<"height" | "width" | "marginLeft" | "paddingLeft", MotionValue<string>> {
	return {
		height: useRailLength("40px", dense ? "2.25rem" : "2.5rem"),
		paddingLeft: useRailLength("calc(20px - 0.625rem)", "1.125rem"),
		marginLeft: useRailLength("6px", "0px"),
		width: useRailLength("40px", "100%"),
	};
}

/** Width below which the controls that cannot morph (mode switch, footer) use their rail layout. */
const COMPACT_BELOW_WIDTH = COLLAPSED_WIDTH + (EXPANDED_WIDTH - COLLAPSED_WIDTH) * 0.45;

/**
 * True while the panel is narrow enough for rail layouts. Flips part-way through a toggle, at the bottom of
 * `useCompactFade`, so the swap itself is never seen. Outside the provider it returns `fallback`.
 *
 * Trap: it listens to the width, not `progress`: `progress` is a `useTransform` that `MainAppProvider` re-computes
 * while rendering, and a subscriber on it gets notified mid-render ("Cannot update a component while rendering a different one").
 */
export function useCompact(fallback = false): boolean {
	const collapse = useOptionalCollapseMotion();
	const subscribe = useCallback((notify: () => void): (() => void) => (collapse ? collapse.width.on("change", notify) : (): void => {}), [collapse]);
	const read = useCallback((): boolean => (collapse ? collapse.width.get() < COMPACT_BELOW_WIDTH : fallback), [collapse, fallback]);
	return useSyncExternalStore(subscribe, read);
}

/**
 * Marks the sidebar `data-collapsed` while it is narrow (see `useCompact`). Written straight to the element: the
 * flip comes mid-toggle, and going through state would re-render the whole sidebar in the middle of the movement.
 */
export function useCompactAttribute(ref: RefObject<HTMLElement | null>): void {
	// Hooks
	const { width } = useCollapseMotion();

	// Functions
	function bindAttribute(): () => void {
		function sync(now: number): void {
			const panel = ref.current;
			if (!panel) return;
			if (now < COMPACT_BELOW_WIDTH) panel.dataset.collapsed = "true";
			else delete panel.dataset.collapsed;
		}
		sync(width.get());
		return width.on("change", sync);
	}

	// Effects
	useLayoutEffect(bindAttribute, [width, ref]);
}

/** Opacity that dips to 0 exactly where `useCompact` flips, and is 1 at rest on both sides. */
export function useCompactFade(): MotionValue<number> {
	const collapse = useOptionalCollapseMotion();
	const still = useMotionValue<number>(EXPANDED_WIDTH);
	const span = EXPANDED_WIDTH - COLLAPSED_WIDTH;
	return useTransform(collapse?.width ?? still, [COLLAPSED_WIDTH + span * 0.12, COMPACT_BELOW_WIDTH, EXPANDED_WIDTH - span * 0.18], [1, 0, 1]);
}

/** Build the progress motion value (0 = collapsed, 1 = expanded) from a width value. */
export function useCollapseProgress(width: MotionValue<number>): MotionValue<number> {
	return useTransform(width, [COLLAPSED_WIDTH, EXPANDED_WIDTH], [0, 1]);
}
