import { animate, useMotionValue, useTransform, type MotionValue } from "motion/react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { setShellSettling } from "./shellSettling.ts";
import {
	EXPANDED_WIDTH,
	isWidthSettled,
	COLLAPSED_WIDTH,
	collapseLabelFrom,
	collapseLabelDelay,
	collapseLabelTransition,
	collapseWidthTransition,
	type CollapsePreset,
} from "./collapse.ts";

export type CollapseMotionValue = {
	progress: MotionValue<number>;
	width: MotionValue<number>;
	preset: CollapsePreset;
	railReady: boolean;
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
 * Animates the shared sidebar width. The main column follows that value with
 * a transform only, so page content keeps a fixed layout size during the toggle.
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

type WidthOpts = {
	width: MotionValue<number>;
	preset: CollapsePreset;
	collapsed: boolean;
	/** When false, a parent already drives this motion value. */
	enabled?: boolean;
	instant: boolean;
};

/** Animates a shared width motion value when `collapsed` changes. Instant on first paint so a saved rail does not play a collapse. */
export function useCollapseWidth(opts: WidthOpts): void {
	// Args
	const { width, collapsed, instant, preset, enabled = true } = opts;

	// Refs
	const booted = useRef<boolean>(false);

	// Functions
	function syncWidth(): (() => void) | undefined {
		if (!enabled) return;
		const target = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
		if (!booted.current) {
			booted.current = true;
			width.set(target);
			return;
		}
		const controls = animate(width, target, collapseWidthTransition(preset, instant));
		return (): void => controls.stop();
	}

	// Effects
	useEffect(syncWidth, [width, collapsed, instant, preset, enabled]);
}

type Chrome = {
	maxWidth: MotionValue<number>;
	opacity: MotionValue<number>;
	rotate: MotionValue<number>;
	skewX: MotionValue<number>;
	scale: MotionValue<number>;
	x: MotionValue<number>;
	y: MotionValue<number>;
};

/** Per-item label / chrome motion that staggers with the active entrance family. Retargetable. */
export function useCollapseChrome(index: number): Chrome {
	// Hooks
	const { collapsed, instant, preset } = useCollapseMotion();
	const from = collapseLabelFrom(preset, index);
	const hidden = collapsed;

	const rotate = useMotionValue<number>(hidden ? from.rotate : 0);
	const skewX = useMotionValue<number>(hidden ? from.skewX : 0);
	const scale = useMotionValue<number>(hidden ? from.scale : 1);
	const maxWidth = useMotionValue<number>(hidden ? 0 : 180);
	const opacity = useMotionValue<number>(hidden ? 0 : 1);
	const x = useMotionValue<number>(hidden ? from.x : 0);
	const y = useMotionValue<number>(hidden ? from.y : 0);

	// Refs
	const booted = useRef<boolean>(false);

	// Functions
	function syncChrome(): () => void {
		const expanding = !collapsed;
		const nextFrom = collapseLabelFrom(preset, index);
		if (!booted.current) {
			booted.current = true;
			opacity.set(expanding ? 1 : 0);
			x.set(expanding ? 0 : nextFrom.x);
			y.set(expanding ? 0 : nextFrom.y);
			rotate.set(expanding ? 0 : nextFrom.rotate);
			skewX.set(expanding ? 0 : nextFrom.skewX);
			scale.set(expanding ? 1 : nextFrom.scale);
			maxWidth.set(expanding ? 180 : 0);
			return (): void => {};
		}
		const delay = collapseLabelDelay(preset, index, expanding);
		const tw = collapseLabelTransition(preset, instant, delay);
		// ponytail: maxWidth must not bounce — overshoot reflows glyphs mid-spring.
		const widthTw = instant ? tw : { ...tw, bounce: 0 };
		const controls = [
			animate(opacity, expanding ? 1 : 0, tw),
			animate(maxWidth, expanding ? 180 : 0, widthTw),
			animate(x, expanding ? 0 : nextFrom.x, tw),
			animate(y, expanding ? 0 : nextFrom.y, tw),
			animate(rotate, expanding ? 0 : nextFrom.rotate, tw),
			animate(skewX, expanding ? 0 : nextFrom.skewX, tw),
			animate(scale, expanding ? 1 : nextFrom.scale, tw),
		];
		return (): void => {
			for (const control of controls) control.stop();
		};
	}

	// Effects
	useEffect(syncChrome, [collapsed, instant, preset, index, opacity, x, y, rotate, skewX, scale, maxWidth]);

	return { opacity, x, y, rotate, skewX, scale, maxWidth };
}

/** True once the width motion value has settled on the collapsed rail, so flyouts can open. */
export function useRailReady(width: MotionValue<number>, collapsed: boolean): boolean {
	// State
	const [railReady, setRailReady] = useState<boolean>(() => collapsed && isWidthSettled(width.get(), true));

	// Functions
	function bindReady(): () => void {
		function onChange(next: number): void {
			const ready = collapsed && isWidthSettled(next, true);
			setRailReady((prev: boolean): boolean => (prev === ready ? prev : ready));
		}
		onChange(width.get());
		return width.on("change", onChange);
	}

	// Effects
	useEffect(bindReady, [width, collapsed]);

	return railReady;
}

/** Build the progress motion value (0 = collapsed, 1 = expanded) from a width value. */
export function useCollapseProgress(width: MotionValue<number>): MotionValue<number> {
	return useTransform(width, [COLLAPSED_WIDTH, EXPANDED_WIDTH], [0, 1]);
}
