import { useHoldPress } from "@/components/ui/animated/form/button/useHoldPress.ts";
import { closeSound } from "@/utils/sound/sounds/close.ts";
import { deleteSound } from "@/utils/sound/sounds/delete.ts";
import { tapSound } from "@/utils/sound/sounds/tap.ts";
import { useCallback, useId, useRef, useState } from "react";
import { useSound } from "@/utils/sound/index.tsx";
import { useReducedMotion } from "motion/react";

import type { ButtonPressOverlayProps } from "@/components/ui/animated/form/button/parts/ButtonPressOverlay.tsx";
import type { Ripple } from "@/components/ui/animated/form/button/parts/ButtonRipples.tsx";
import type { ButtonProps } from "@/components/ui/animated/form/button/index.tsx";
import type { Button as ButtonPrimitive } from "@base-ui/react/button";

type ButtonPointerEvent = Parameters<NonNullable<ButtonPrimitive.Props["onPointerDown"]>>[0];
type ButtonKeyboardEvent = Parameters<NonNullable<ButtonPrimitive.Props["onKeyDown"]>>[0];
type ButtonClickEvent = Parameters<NonNullable<ButtonPrimitive.Props["onClick"]>>[0];
type ButtonFocusEvent = Parameters<NonNullable<ButtonPrimitive.Props["onBlur"]>>[0];

type PressHandlers = {
	onBlur: (event: ButtonFocusEvent) => void;
	onClick: (event: ButtonClickEvent) => void;
	onKeyUp: (event: ButtonKeyboardEvent) => void;
	onKeyDown: (event: ButtonKeyboardEvent) => void;
	onPointerUp: (event: ButtonPointerEvent) => void;
	onPointerLeave: (event: ButtonPointerEvent) => void;
	onPointerCancel: (event: ButtonPointerEvent) => void;
	onPointerDown: (event: ButtonPointerEvent) => void;
};

export type ButtonPressRootProps = Pick<
	ButtonProps,
	"type" | "aria-describedby" | "onBlur" | "onClick" | "onKeyUp" | "onKeyDown" | "onPointerUp" | "onPointerLeave" | "onPointerCancel" | "onPointerDown"
>;

export type ButtonPress = {
	rootProps: ButtonPressRootProps;
	overlayProps: ButtonPressOverlayProps | null;
};

function resolveRootProps(props: ButtonProps, holdEnabled: boolean, rippleActive: boolean, describedBy: string, handlers: PressHandlers): ButtonPressRootProps {
	return {
		onBlur: holdEnabled ? handlers.onBlur : props.onBlur,
		onClick: holdEnabled ? handlers.onClick : props.onClick,
		onKeyUp: holdEnabled ? handlers.onKeyUp : props.onKeyUp,
		type: holdEnabled ? (props.type ?? "button") : props.type,
		onKeyDown: holdEnabled ? handlers.onKeyDown : props.onKeyDown,
		onPointerUp: holdEnabled ? handlers.onPointerUp : props.onPointerUp,
		"aria-describedby": describedBy.length > 0 ? describedBy : undefined,
		onPointerLeave: holdEnabled ? handlers.onPointerLeave : props.onPointerLeave,
		onPointerCancel: holdEnabled ? handlers.onPointerCancel : props.onPointerCancel,
		onPointerDown: holdEnabled || rippleActive ? handlers.onPointerDown : props.onPointerDown,
	};
}

/**
 * Hold-to-confirm + ripple state for {@link ButtonProps}. Returns the handler / aria overrides
 * to spread over the caller's props and the overlay props (null when neither effect is active).
 */
export function useButtonPress(props: ButtonProps): ButtonPress {
	// Props
	const {
		ripple,
		onBlur,
		onClick,
		onKeyUp,
		disabled,
		onKeyDown,
		onPointerUp,
		holdDuration = 0,
		onPointerDown,
		onHoldComplete,
		onPointerLeave,
		onPointerCancel,
		sound = false,
		state: stateProp,
	} = props;

	// Refs
	const nextRippleId = useRef<number>(0);

	// State
	const [ripples, setRipples] = useState<Array<Ripple>>([]);
	const [holdAnnouncement, setHoldAnnouncement] = useState<string>("");

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const holdHintId = useId();

	// Constants
	const isBusy = (stateProp ?? "idle") === "loading";
	const holdEnabled = typeof holdDuration === "number" && holdDuration > 0 && !disabled && !isBusy;
	const holdSound = sound && holdEnabled;
	const rippleActive = Boolean(ripple && !reduce && !disabled && !isBusy && !holdEnabled);
	const describedBy = [holdEnabled ? holdHintId : undefined, props["aria-describedby"]]
		.filter((id): id is string => typeof id === "string" && id.length > 0)
		.join(" ");

	// Dependant Hooks
	// Hold mirrors BeUI DeleteButton: tap to arm, close on cancel, crumple once confirmed.
	const playHoldTap = useSound(tapSound, { enabled: holdSound });
	const playHoldCancel = useSound(closeSound, { enabled: holdSound });
	const playHoldDelete = useSound(deleteSound, { enabled: holdSound });
	const hold = useHoldPress({
		durationMs: holdDuration,
		enabled: holdEnabled,
		reduceMotion: reduce,
		onBegin: playHoldTap,
		onCancel: playHoldCancel,
		onComplete: () => {
			playHoldDelete();
			setHoldAnnouncement("Confirmed");
			onHoldComplete?.();
		},
	});

	// Memoized Functions
	/** Hold starts on primary-down; ripple is spawned from the press point. */
	const handlePointerDown = useCallback(
		(event: ButtonPointerEvent): void => {
			if (holdEnabled) hold.binders.onPointerDown(event);

			if (rippleActive && event.button === 0) {
				const rect = event.currentTarget.getBoundingClientRect();
				// Diagonal × 2 so ink still covers corners when pressing near an edge.
				const rippleSize = Math.hypot(rect.width, rect.height) * 2;
				const id = nextRippleId.current++;
				setRipples(
					(current: Array<Ripple>): Array<Ripple> => [...current, { id, x: event.clientX - rect.left, y: event.clientY - rect.top, size: rippleSize }],
				);
			}

			onPointerDown?.(event);
		},
		[holdEnabled, hold.binders, rippleActive, onPointerDown],
	);

	const handlePointerUp = useCallback(
		(event: ButtonPointerEvent): void => {
			if (holdEnabled) hold.binders.onPointerUp(event);
			onPointerUp?.(event);
		},
		[holdEnabled, hold.binders, onPointerUp],
	);

	const handlePointerCancel = useCallback(
		(event: ButtonPointerEvent): void => {
			if (holdEnabled) hold.binders.onPointerCancel(event);
			onPointerCancel?.(event);
		},
		[holdEnabled, hold.binders, onPointerCancel],
	);

	const handlePointerLeave = useCallback(
		(event: ButtonPointerEvent): void => {
			if (holdEnabled) hold.binders.onPointerLeave(event);
			onPointerLeave?.(event);
		},
		[holdEnabled, hold.binders, onPointerLeave],
	);

	const handleKeyDown = useCallback(
		(event: ButtonKeyboardEvent): void => {
			if (holdEnabled) hold.binders.onKeyDown(event);
			onKeyDown?.(event);
		},
		[holdEnabled, hold.binders, onKeyDown],
	);

	const handleKeyUp = useCallback(
		(event: ButtonKeyboardEvent): void => {
			if (holdEnabled) hold.binders.onKeyUp(event);
			onKeyUp?.(event);
		},
		[holdEnabled, hold.binders, onKeyUp],
	);

	const handleBlur = useCallback(
		(event: ButtonFocusEvent): void => {
			if (holdEnabled) hold.binders.onBlur(event);
			onBlur?.(event);
		},
		[holdEnabled, hold.binders, onBlur],
	);

	const handleClick = useCallback(
		(event: ButtonClickEvent): void => {
			if (holdEnabled) {
				hold.binders.onClick(event);
				return;
			}
			onClick?.(event);
		},
		[holdEnabled, hold.binders, onClick],
	);

	const removeRipple = useCallback((id: number): void => {
		setRipples((current: Array<Ripple>): Array<Ripple> => current.filter((item: Ripple): boolean => item.id !== id));
	}, []);

	const handlers: PressHandlers = {
		onBlur: handleBlur,
		onClick: handleClick,
		onKeyUp: handleKeyUp,
		onKeyDown: handleKeyDown,
		onPointerUp: handlePointerUp,
		onPointerLeave: handlePointerLeave,
		onPointerCancel: handlePointerCancel,
		onPointerDown: handlePointerDown,
	};

	return {
		rootProps: resolveRootProps(props, holdEnabled, rippleActive, describedBy, handlers),
		overlayProps:
			holdEnabled || rippleActive
				? { holdEnabled, rippleActive, overlayRef: hold.overlayRef, holdHintId, holdAnnouncement, ripples, onRippleComplete: removeRipple }
				: null,
	};
}
