import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, RefObject } from "react";

export type UseHoldPressOptions = {
	/** Hold length in ms before `onComplete`. Ignored when `enabled` is false. */
	durationMs: number;
	enabled: boolean;
	onComplete?: () => void;
	/** Fires when a hold gesture starts (primary-down / Space / Enter). */
	onBegin?: () => void;
	/** Fires when an in-progress hold aborts before `onComplete`. */
	onCancel?: () => void;
	/** Skip fill interpolation; still wait `durationMs` before `onComplete`. */
	reduceMotion?: boolean;
};

/**
 * Pointer / keyboard handlers to spread onto the pressable.
 * `onClick` is always swallowed. `onPointerLeave` is a no-op — capture owns the gesture.
 */
export type UseHoldPressBinders = {
	onPointerDown: (event: PointerEvent) => void;
	onPointerUp: (event: PointerEvent) => void;
	onPointerCancel: (event: PointerEvent) => void;
	onPointerLeave: (event: PointerEvent) => void;
	onKeyDown: (event: KeyboardEvent) => void;
	onKeyUp: (event: KeyboardEvent) => void;
	onBlur: (event: FocusEvent) => void;
	onClick: (event: MouseEvent) => void;
};

export type UseHoldPressResult = {
	/** Fill bar — hook writes `transform: scaleX(0…1)` here; no React progress state. */
	overlayRef: RefObject<HTMLElement | null>;
	binders: UseHoldPressBinders;
};

const NOOP = (): void => undefined;

const INERT_BINDERS: UseHoldPressBinders = {
	onPointerDown: NOOP,
	onPointerUp: NOOP,
	onPointerCancel: NOOP,
	onPointerLeave: NOOP,
	onKeyDown: NOOP,
	onKeyUp: NOOP,
	onBlur: NOOP,
	onClick: NOOP,
};

function isHoldKey(key: string): boolean {
	return key === " " || key === "Enter";
}

function releasePointerCapture(node: HTMLElement | null, pointerId: number | null): void {
	if (!node || pointerId === null || pointerId === undefined) return;
	try {
		if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
	} catch {
		// already released
	}
}

/**
 * Hold-to-confirm (primary pointer, Space/Enter).
 *
 * Progress is a DOM write on {@link UseHoldPressResult.overlayRef} — React does not
 * re-render per frame. Primary-down captures the pointer so a 1px drift does not
 * cancel; early release / cancel / blur / `visibilitychange` (hidden) / window
 * blur abort. `onComplete` fires once at 100%.
 *
 * Does not gate implicit form submit (`Enter` in a field). Callers must use
 * `type="button"` and submit from `onComplete`.
 */
export function useHoldPress({ durationMs, enabled, onComplete, onBegin, onCancel, reduceMotion = false }: UseHoldPressOptions): UseHoldPressResult {
	// Refs
	const overlayRef = useRef<HTMLElement | null>(null);
	const onCompleteRef = useRef(onComplete);
	const onBeginRef = useRef(onBegin);
	const onCancelRef = useRef(onCancel);
	const reduceMotionRef = useRef(reduceMotion);
	const startMsRef = useRef<number | null>(null);
	const rafRef = useRef<number | null>(null);
	const completedRef = useRef(false);
	const beganRef = useRef(false);
	const pointerActiveRef = useRef(false);
	const keyActiveRef = useRef(false);
	const capturedRef = useRef(false);
	const captureNodeRef = useRef<HTMLElement | null>(null);
	const pointerIdRef = useRef<number | null>(null);

	// Memoized Functions
	const writeProgress = useCallback((value: number): void => {
		const node = overlayRef.current;
		if (node) node.style.transform = `scaleX(${value})`;
	}, []);

	const stopRaf = useCallback((): void => {
		if (rafRef.current !== null && rafRef.current !== undefined) {
			cancelAnimationFrame(rafRef.current);
			rafRef.current = null;
		}
	}, []);

	const dropCapture = useCallback((): void => {
		releasePointerCapture(captureNodeRef.current, pointerIdRef.current);
		captureNodeRef.current = null;
		pointerIdRef.current = null;
		capturedRef.current = false;
	}, []);

	/** Abort the gesture and rewind the fill. */
	const reset = useCallback((): void => {
		const shouldCancel = beganRef.current && !completedRef.current;
		stopRaf();
		dropCapture();
		startMsRef.current = null;
		completedRef.current = false;
		beganRef.current = false;
		pointerActiveRef.current = false;
		keyActiveRef.current = false;
		writeProgress(0);
		if (shouldCancel) onCancelRef.current?.();
	}, [dropCapture, stopRaf, writeProgress]);

	/** Drive the fill until duration elapses, then fire `onComplete` once. */
	const tick = useCallback(
		(now: number): void => {
			const start = startMsRef.current;
			if (start === null || start === undefined) return;
			const next = Math.min(1, (now - start) / durationMs);
			if (!reduceMotionRef.current) writeProgress(next);
			if (next >= 1) {
				if (!completedRef.current) {
					completedRef.current = true;
					onCompleteRef.current?.();
				}
				return;
			}
			rafRef.current = requestAnimationFrame(tick);
		},
		[durationMs, writeProgress],
	);

	/** Restart the fill from zero for this press. */
	const begin = useCallback((): void => {
		if (!enabled || durationMs <= 0) return;
		stopRaf();
		completedRef.current = false;
		beganRef.current = true;
		startMsRef.current = performance.now();
		writeProgress(reduceMotion ? 1 : 0);
		rafRef.current = requestAnimationFrame(tick);
		onBeginRef.current?.();
	}, [durationMs, enabled, reduceMotion, stopRaf, tick, writeProgress]);

	/** Completed holds only drop capture; aborted holds reset the fill. */
	const endPress = useCallback((): void => {
		if (completedRef.current) {
			stopRaf();
			dropCapture();
			startMsRef.current = null;
			pointerActiveRef.current = false;
			keyActiveRef.current = false;
			completedRef.current = false;
			beganRef.current = false;
			writeProgress(0);
			return;
		}
		reset();
	}, [dropCapture, reset, stopRaf, writeProgress]);

	/** Capture the primary pointer so drift doesn't cancel, then start the hold. */
	const onPointerDown = useCallback(
		(event: PointerEvent): void => {
			if (!enabled || event.button !== 0) return;
			const node = event.currentTarget as HTMLElement;
			try {
				node.setPointerCapture(event.pointerId);
				captureNodeRef.current = node;
				pointerIdRef.current = event.pointerId;
				capturedRef.current = true;
			} catch {
				capturedRef.current = false;
			}
			pointerActiveRef.current = true;
			begin();
		},
		[begin, enabled],
	);

	const onPointerUp = useCallback(
		(_event: PointerEvent): void => {
			if (!pointerActiveRef.current) return;
			endPress();
		},
		[endPress],
	);

	const onPointerCancel = useCallback(
		(_event: PointerEvent): void => {
			if (!pointerActiveRef.current) return;
			reset();
		},
		[reset],
	);

	const onPointerLeave = useCallback(
		(_event: PointerEvent): void => {
			// Capture owns the gesture. Without capture, leaving the box is the only cancel.
			if (!pointerActiveRef.current || capturedRef.current) return;
			reset();
		},
		[reset],
	);

	const onKeyDown = useCallback(
		(event: KeyboardEvent): void => {
			if (!enabled || !isHoldKey(event.key) || event.repeat) return;
			event.preventDefault();
			keyActiveRef.current = true;
			begin();
		},
		[begin, enabled],
	);

	const onKeyUp = useCallback(
		(event: KeyboardEvent): void => {
			if (!isHoldKey(event.key) || !keyActiveRef.current) return;
			event.preventDefault();
			endPress();
		},
		[endPress],
	);

	const onBlur = useCallback(
		(_event: FocusEvent): void => {
			if (!pointerActiveRef.current && !keyActiveRef.current) return;
			reset();
		},
		[reset],
	);

	const onClick = useCallback((event: MouseEvent): void => {
		event.preventDefault();
		event.stopPropagation();
	}, []);

	// Memoized Constants
	const liveBinders = useMemo<UseHoldPressBinders>(
		() => ({ onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, onKeyDown, onKeyUp, onBlur, onClick }),
		[onBlur, onClick, onKeyDown, onKeyUp, onPointerCancel, onPointerDown, onPointerLeave, onPointerUp],
	);

	// Functions
	function clearHoldOnUnmount(): () => void {
		return function abortHold(): void {
			stopRaf();
			dropCapture();
		};
	}

	function resetWhenDisabled(): void {
		if (!enabled) reset();
	}

	/** Abort the hold when the tab hides or the window blurs. */
	function syncPageAbortListeners(): (() => void) | undefined {
		if (!enabled) return;
		function onVisibility(): void {
			if (document.hidden) reset();
		}
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("blur", reset);
		return function removePageAbortListeners(): void {
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("blur", reset);
		};
	}

	// Effects
	useLayoutEffect(() => {
		onCompleteRef.current = onComplete;
		onBeginRef.current = onBegin;
		onCancelRef.current = onCancel;
		reduceMotionRef.current = reduceMotion;
	}, [onBegin, onCancel, onComplete, reduceMotion]);
	useEffect(clearHoldOnUnmount, [dropCapture, stopRaf]);
	useEffect(resetWhenDisabled, [enabled, reset]);
	useEffect(syncPageAbortListeners, [enabled, reset]);

	return { overlayRef, binders: enabled ? liveBinders : INERT_BINDERS };
}
