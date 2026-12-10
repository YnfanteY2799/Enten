import { FIELD_STATE_WRAPPER_CLASS } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { cva } from "class-variance-authority";

import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import type { ReactNode } from "react";

/** When to run validation and show errors (same names as react-hook-form `mode`). */
export type InputValidationMode = "onChange" | "onBlur" | "onTouched" | "onSubmit";

export type InputValidationResult = { isValid: boolean; message?: string };

export const MOTION_TRANSITION = { type: "spring" as const, stiffness: 400, damping: 30 };

/** Outside labels: overdamped spring — animates without the rest→float bounce. */
export const OUTSIDE_LABEL_MOTION_TRANSITION = { type: "spring" as const, stiffness: 400, damping: 45 };

/** Reduced motion: labels jump straight to their target instead of springing. */
export const REDUCED_JUMP = { duration: 0 } as const;

/** End-slot glyphs (clear, loader, check, error X) pop in from 75 % — never from nothing. */
export const ADORNMENT_ANIMATE_IN = { opacity: 1, scale: 1 } as const;
export const ADORNMENT_ANIMATE_OUT = { opacity: 0, scale: 0.75 } as const;
export const ADORNMENT_TRANSITION = { duration: 0.15, ease: MOTION_EASE_SMOOTH } as const;
export const CLEAR_ADORNMENT_MOTION = { hidden: ADORNMENT_ANIMATE_OUT, visible: ADORNMENT_ANIMATE_IN } as const;

export const DEFAULT_CLEAR_LABEL = "Clear input";
export const DEFAULT_INVALID_VALUE_MESSAGE = "Invalid value";
export const DEFAULT_REQUIRED_VALUE_MESSAGE = "Please fill out this field.";

export const OUTSIDE_LABEL_LAYOUT = {
	sm: { center: 16, padding: 22, floatOffset: -2, restYOffset: -10 },
	md: { center: 18, padding: 28, floatOffset: -3, restYOffset: -12 },
	lg: { center: 20, padding: 30, floatOffset: -3, restYOffset: -12 },
} as const;

export type InputSize = keyof typeof OUTSIDE_LABEL_LAYOUT;

/**
 * Label targets are transform-only (`y`/`x`; the label is pinned `top-0`).
 * The shell reserves `layout.padding` statically (paddingTop + negative marginTop),
 * so the rest target must offset past that padding to sit centered in the input.
 */
export function getOutsideLabelRestAnimate(inputSize: InputSize): { y: number; x: number } {
	const layout = OUTSIDE_LABEL_LAYOUT[inputSize];
	return { y: layout.padding + layout.center + layout.restYOffset, x: 0 };
}

export function getOutsideLabelFloatAnimate(inputSize: InputSize, x = 0): { y: number; x: number } {
	return { y: OUTSIDE_LABEL_LAYOUT[inputSize].floatOffset, x };
}

export function resolveInputSize(size: "sm" | "md" | "lg" | null | undefined): InputSize {
	return size && size in OUTSIDE_LABEL_LAYOUT ? size : "md";
}

export const OUTSIDE_LABEL_REST_CLASS = {
	sm: "text-sm font-normal leading-5 text-muted-foreground",
	md: "text-base font-normal leading-6 text-muted-foreground",
	lg: "text-base font-normal leading-6 text-muted-foreground",
} as const;

export const OUTSIDE_LABEL_FLOAT_CLASS = {
	sm: "text-sm font-medium leading-5 text-foreground",
	md: "text-base font-medium leading-6 text-foreground",
	lg: "text-base font-medium leading-6 text-foreground",
} as const;

export const LEFT_TEXT_EXTRA_CH = 2;

/** Matches `inset-s-2.5` on the outside floating label. */
export const OUTSIDE_LABEL_START_INSET_PX = 10;

/** Matches `inset-s-9` when an inline-start addon is present. */
export const INLINE_START_ADDON_RESERVE_PX = 36;

/** Float `x`: cancel startContent's extra `inset-s-9` so the label sits at the field start. */
export function getOutsideLabelX(hasStartContent: boolean): number {
	return hasStartContent ? -(INLINE_START_ADDON_RESERVE_PX - OUTSIDE_LABEL_START_INSET_PX) : 0;
}

export const LEFT_LABEL_LAYOUT = {
	sm: { inset: 8, gap: 8, textGap: 8, fallbackRest: 48 },
	md: { inset: 10, gap: 8, textGap: 8, fallbackRest: 56 },
	lg: { inset: 12, gap: 8, textGap: 8, fallbackRest: 64 },
} as const;

export function getNativeValidationMessage(input: HTMLInputElement | null): string | undefined {
	return !input || input.validity.valid ? undefined : input.validationMessage || undefined;
}

/** Length check on the value itself — native `tooShort` only fires after a user edit, so a programmatic value would slip past it. */
export function getLengthValidationMessage(value: string, minLength?: number, maxLength?: number): string | undefined {
	if (minLength !== undefined && value.length > 0 && value.length < minLength) return `Must be at least ${minLength} characters.`;
	if (maxLength !== undefined && value.length > maxLength) return `Must be no more than ${maxLength} characters.`;
	return undefined;
}

/** ponytail: ~0.55em/char heuristic until ResizeObserver measures; upgrade path is always the measured width. */
export function estimateLabelWidthPx(label: ReactNode, isRequired: boolean): number {
	return typeof label !== "string" ? 0 : (label.length + (isRequired ? 1 : 0)) * 8;
}

type FieldChromeFlagsArgs = {
	effectiveState: FormControlState;
	resolvedError: ReactNode;
	successMessage: ReactNode;
	capsLockActive: boolean;
	isFocused: boolean;
	isDisabled: boolean;
	isClearable: boolean;
	endContent: ReactNode;
};

type FieldChromeFlags = {
	ariaInvalid: true | undefined;
	showError: boolean;
	showSuccess: boolean;
	showCapsLock: boolean;
	hasEndAdornment: boolean;
};

/** Which feedback the chrome shows for the current state, and whether the end slot needs reserved padding. */
export function getFieldChromeFlags(args: FieldChromeFlagsArgs): FieldChromeFlags {
	const { effectiveState, resolvedError, successMessage, capsLockActive, isFocused, isDisabled, isClearable, endContent } = args;
	const isError = effectiveState === "error";
	const isSuccess = effectiveState === "success";
	return {
		ariaInvalid: isError ? true : undefined,
		showError: isError && Boolean(resolvedError),
		showSuccess: isSuccess && Boolean(successMessage),
		showCapsLock: capsLockActive && isFocused && !isDisabled,
		hasEndAdornment: isClearable || Boolean(endContent) || effectiveState === "loading" || isSuccess || isError,
	};
}

export const inputWrapperVariants = cva(
	"relative flex min-w-0 items-center overflow-visible shadow-xs transition-[color,box-shadow,border-color,background-color] outline-none focus-within:ring-3 not-has-disabled:hover:border-foreground/30 has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50",
	{
		variants: {
			variant: {
				flat: "border border-transparent bg-secondary/60 dark:bg-secondary/40",
				bordered: "border border-input bg-transparent dark:bg-input/30",
				faded: "border border-transparent bg-muted",
				underlined:
					"rounded-none border-0 border-b border-input bg-transparent shadow-none focus-within:border-b-2 focus-within:border-ring focus-within:ring-0",
			},
			color: {
				default: "focus-within:border-ring focus-within:ring-ring/50",
				primary: "focus-within:border-primary focus-within:ring-primary/30",
				danger: "focus-within:border-destructive focus-within:ring-destructive/25",
				secondary: "focus-within:border-secondary-foreground/30 focus-within:ring-secondary-foreground/20",
				success: "focus-within:border-green-600 focus-within:ring-green-600/25 dark:focus-within:border-green-500 dark:focus-within:ring-green-500/25",
				warning: "focus-within:border-amber-600 focus-within:ring-amber-600/25 dark:focus-within:border-amber-500 dark:focus-within:ring-amber-500/25",
			},
			size: { sm: "h-8", md: "h-9", lg: "h-10" },
			fullWidth: { true: "w-full", false: "w-auto" },
			radius: { none: "rounded-none", sm: "rounded-sm", md: "rounded-md", lg: "rounded-lg", full: "rounded-full" },
			fieldState: { idle: "", loading: "", success: FIELD_STATE_WRAPPER_CLASS.success, error: FIELD_STATE_WRAPPER_CLASS.error },
		},
		defaultVariants: { size: "md", radius: "md", fullWidth: true, fieldState: "idle", color: "default", variant: "bordered" },
	},
);

export const inputFieldVariants = cva(
	"h-full w-full min-w-0 flex-1 rounded-none border-0 bg-transparent shadow-none outline-none file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-0 focus-visible:ring-0 disabled:cursor-not-allowed",
	{
		variants: {
			size: { sm: "px-2 text-sm file:h-6 file:text-xs", md: "px-2.5 text-base file:h-7 file:text-sm md:text-sm", lg: "px-3 text-base file:h-8 file:text-sm" },
			labelInside: { true: "pt-4 pb-1", false: "py-1" },
			hasStartContent: { true: "ps-1", false: "" },
			hasEndAdornment: { true: "pe-1", false: "" },
		},
		defaultVariants: { size: "md", labelInside: false, hasStartContent: false, hasEndAdornment: false },
	},
);
