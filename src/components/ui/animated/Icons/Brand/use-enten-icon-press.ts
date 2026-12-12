import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import type { ClickSim } from "./enten-icon-click.ts";

export type EntenIconClickEvent = MouseEvent<HTMLSpanElement> | KeyboardEvent<HTMLSpanElement>;

type EntenIconPressOptions = {
	sim: ClickSim;
	/** Play the press/click animation at all. */
	clickAnimation: boolean;
	/** `noAnimation` is off. */
	animated: boolean;
	/** Motion is allowed (no reduced-motion preference, not `noAnimation`). */
	shouldAnimate: boolean;
	prefersReducedMotion: boolean;
	/** The intro is over and no break-loop clash is running: a click may play the full effect. */
	canPlayClick: () => boolean;
	onClick?: (event: EntenIconClickEvent) => void;
};

type EntenIconPressHandlers = {
	onClick?: (event: MouseEvent<HTMLSpanElement>) => void;
	onPointerDown?: (event: PointerEvent<HTMLSpanElement>) => void;
	onPointerUp?: () => void;
	onPointerLeave?: () => void;
	onPointerCancel?: () => void;
	onKeyDown?: (event: KeyboardEvent<HTMLSpanElement>) => void;
	onKeyUp?: (event: KeyboardEvent<HTMLSpanElement>) => void;
	onBlur?: () => void;
};

const PRIMARY_BUTTON = 0;

/**
 * Pointer + keyboard wiring for EntenIcon.
 * Pointer down squashes the icon, a click plays the full effect. With `onClick` the icon behaves like a button
 * (Enter on key down, Space on key up) and the handler also receives keyboard activations.
 * Clicks during the intro (or a break-loop clash) only squash; the handler still fires.
 */
export function useEntenIconPress(options: EntenIconPressOptions): EntenIconPressHandlers {
	const { sim, clickAnimation, animated, shouldAnimate, prefersReducedMotion, canPlayClick, onClick } = options;
	const isInteractive = Boolean(onClick);

	function press(): void {
		if (clickAnimation && shouldAnimate) sim.press();
	}

	function release(): void {
		if (clickAnimation) sim.release();
	}

	function activate(): void {
		if (!clickAnimation) return;
		if (!shouldAnimate) {
			if (prefersReducedMotion && animated) sim.pulse();
			return;
		}
		if (canPlayClick()) sim.click();
		else sim.release();
	}

	function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>): void {
		if (event.target !== event.currentTarget) return;
		if (event.key === "Enter" && !event.repeat) {
			event.preventDefault();
			press();
			activate();
			onClick?.(event);
		} else if (event.key === " ") {
			event.preventDefault();
			if (!event.repeat) press();
		}
	}

	function handleKeyUp(event: KeyboardEvent<HTMLSpanElement>): void {
		if (event.target !== event.currentTarget || event.key !== " ") return;
		event.preventDefault();
		activate();
		onClick?.(event);
	}

	if (!clickAnimation && !isInteractive) return {};

	return {
		onClick: (event) => {
			activate();
			onClick?.(event);
		},
		onPointerDown: (event) => {
			if (event.button === PRIMARY_BUTTON) press();
		},
		onPointerUp: release,
		onPointerLeave: release,
		onPointerCancel: release,
		...(isInteractive && {
			onKeyDown: handleKeyDown,
			onKeyUp: handleKeyUp,
			onBlur: () => release(),
		}),
	};
}
