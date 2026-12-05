import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
	type InputValidationMode,
	type InputValidationResult,
	getNativeValidationMessage,
	getLengthValidationMessage,
	DEFAULT_INVALID_VALUE_MESSAGE,
	DEFAULT_REQUIRED_VALUE_MESSAGE,
} from "@/components/ui/animated/form/input/shared/input-shared.ts";

/** Debounce window for validationMode="onChange" — coalesces rapid keystrokes. */
const ON_CHANGE_VALIDATION_DEBOUNCE_MS = 150;

type FieldConstraintOptions = {
	minLength?: number;
	maxLength?: number;
	isRequired?: boolean;
	validate?: (value: string) => boolean | string | null | undefined;
};

type UseFieldValidationOptions = FieldConstraintOptions & {
	value: string;
	submitted?: boolean;
	validationMode?: InputValidationMode;
	inputRef: RefObject<HTMLInputElement | null>;
	onValidationChange?: (isValid: boolean, value: string) => void;
};

type FieldValidationState = {
	invalid: boolean;
	message?: string;
};

export type UseFieldValidationResult = {
	validation: FieldValidationState;
	validationInvalid: boolean;
	showFeedback: boolean;
	touched: boolean;
	setTouched: (next: boolean) => void;
	queueValidation: (nextValue: string, input: HTMLInputElement | null, immediate?: boolean) => void;
	validateOnUserInput: (nextValue: string, input: HTMLInputElement | null) => void;
	flushValidationTimer: () => void;
	runValidationImmediate: (nextValue: string, input: HTMLInputElement | null) => void;
	validateOnClear: (input: HTMLInputElement | null) => void;
	shouldValidateChange: boolean;
	shouldValidateBlur: boolean;
	resolveErrorMessage: (errorMessage: ReactNode | ((result: InputValidationResult) => ReactNode) | undefined) => ReactNode | undefined;
};

/** Whether to run validation on each change event. */
function shouldValidateOnChange(mode: InputValidationMode, touched: boolean): boolean {
	return mode === "onChange" || (mode === "onTouched" && touched);
}

/** Whether to run validation on blur. */
function shouldValidateOnBlur(mode: InputValidationMode): boolean {
	return mode === "onBlur" || mode === "onTouched" || mode === "onChange";
}

/** Whether to show invalid styling / error message for the current mode. */
function shouldShowValidationFeedback(mode: InputValidationMode, touched: boolean, submitted: boolean): boolean {
	switch (mode) {
		case "onChange":
			return true;
		case "onBlur":
		case "onTouched":
			return touched;
		case "onSubmit":
			return submitted;
	}
}

function fieldHasValidationConstraints(input: HTMLInputElement | null, { isRequired, minLength, maxLength, validate }: FieldConstraintOptions): boolean {
	if (isRequired || minLength !== undefined || maxLength !== undefined || validate) return true;
	return !input ? false : input.required || Boolean(input.pattern) || input.minLength > 0 || (Number.isFinite(input.maxLength) && input.maxLength > 0);
}

/**
 * Field validation for Input: required → native constraints → length → custom `validate`.
 * Owns `touched`, the `onChange` debounce, and when feedback is allowed to show for the chosen mode.
 */
export default function useFieldValidation(args: UseFieldValidationOptions): UseFieldValidationResult {
	// Arguments
	const { validationMode = "onTouched", isRequired = false, submitted = false, onValidationChange, minLength, maxLength, validate, value, inputRef } = args;

	// Refs
	const lastValidationNotifyRef = useRef<{ value: string; isValid: boolean } | null>(null);
	const validationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const validatedOnUserInputRef = useRef<string | null>(null);
	const onValidationChangeRef = useRef<typeof onValidationChange>(onValidationChange);

	// State
	const [validation, setValidation] = useState<FieldValidationState>({ invalid: false });
	const [touched, setTouched] = useState<boolean>(false);

	// Constants
	const showFeedback = shouldShowValidationFeedback(validationMode, touched, submitted);
	const validationInvalid = showFeedback && validation.invalid;
	const shouldValidateChange = shouldValidateOnChange(validationMode, touched);
	const shouldValidateBlur = shouldValidateOnBlur(validationMode);

	// Memoized Functions
	/** Required, native, length, then custom — empty optional values stay valid. */
	const runValidationImmediate = useCallback(
		(nextValue: string, input: HTMLInputElement | null): void => {
			let invalid = false;
			let message: string | undefined;

			if (isRequired && nextValue.length === 0) {
				invalid = true;
				message = getNativeValidationMessage(input) ?? DEFAULT_REQUIRED_VALUE_MESSAGE;
			}

			if (!invalid) {
				const nativeMessage = getNativeValidationMessage(input);
				invalid = Boolean(nativeMessage);
				message = nativeMessage;
			}

			if (!invalid && (minLength !== undefined || maxLength !== undefined)) {
				const lengthMessage = getLengthValidationMessage(nextValue, minLength, maxLength);
				if (lengthMessage) {
					invalid = true;
					message = lengthMessage;
				}
			}

			// Empty optional: required is handled above; don't let format validators reject "".
			if (!invalid && validate && (nextValue.length > 0 || isRequired)) {
				const customResult = validate(nextValue);
				if (typeof customResult === "string") {
					invalid = true;
					message = customResult;
				} else if (customResult === false) {
					invalid = true;
					message = message ?? DEFAULT_INVALID_VALUE_MESSAGE;
				} else if (customResult === true) {
					const nativeMessage = getNativeValidationMessage(input);
					invalid = Boolean(nativeMessage);
					message = nativeMessage;
				}
			}

			setValidation((prev: FieldValidationState): FieldValidationState => (prev.invalid === invalid && prev.message === message ? prev : { invalid, message }));

			const isValid = !invalid;
			const last = lastValidationNotifyRef.current;

			if (!last || last.value !== nextValue || last.isValid !== isValid) {
				lastValidationNotifyRef.current = { value: nextValue, isValid };
				onValidationChangeRef.current?.(isValid, nextValue);
			}
		},
		[isRequired, minLength, maxLength, validate],
	);

	const flushValidationTimer = useCallback((): void => {
		if (validationTimerRef.current) {
			clearTimeout(validationTimerRef.current);
			validationTimerRef.current = null;
		}
	}, []);

	const queueValidation = useCallback(
		(nextValue: string, input: HTMLInputElement | null, immediate = false): void => {
			flushValidationTimer();

			if (immediate || validationMode !== "onChange") {
				runValidationImmediate(nextValue, input ?? inputRef.current);
				return;
			}

			validationTimerRef.current = setTimeout((): void => {
				validationTimerRef.current = null;
				runValidationImmediate(nextValue, inputRef.current);
			}, ON_CHANGE_VALIDATION_DEBOUNCE_MS);
		},
		[validationMode, runValidationImmediate, flushValidationTimer, inputRef],
	);

	const validateOnUserInput = useCallback(
		(nextValue: string, input: HTMLInputElement | null): void => {
			validatedOnUserInputRef.current = nextValue;
			queueValidation(nextValue, input);
		},
		[queueValidation],
	);

	const validateOnClear = useCallback(
		(input: HTMLInputElement | null): void => {
			validatedOnUserInputRef.current = "";
			queueValidation("", input, true);
		},
		[queueValidation],
	);

	const resolveErrorMessage = useCallback(
		(errorMessage: ReactNode | ((result: InputValidationResult) => ReactNode) | undefined): ReactNode | undefined => {
			const validationResult: InputValidationResult = { isValid: !validationInvalid, message: validation.message };
			return typeof errorMessage === "function" ? errorMessage(validationResult) : (errorMessage ?? validation.message);
		},
		[validationInvalid, validation.message],
	);

	// Functions
	function flushTimerOnUnmount(): () => void {
		return flushValidationTimer;
	}

	/** Re-validate when the value changes from outside (controlled reset, RHF `setValue`); user edits already validated themselves. */
	function syncValueValidation(): void {
		if (validatedOnUserInputRef.current === value) {
			validatedOnUserInputRef.current = null;
			return;
		}
		const input = inputRef.current;
		if (!input) return;
		if (!fieldHasValidationConstraints(input, { isRequired, minLength, maxLength, validate })) return;
		queueValidation(value, input, true);
	}

	function syncSubmitValidation(): void {
		if (validationMode !== "onSubmit" || !submitted) return;
		queueValidation(value, inputRef.current, true);
	}

	// Effects
	useLayoutEffect(() => {
		onValidationChangeRef.current = onValidationChange;
	}, [onValidationChange]);
	useEffect(flushTimerOnUnmount, [flushValidationTimer]);
	useEffect(syncValueValidation, [value, isRequired, minLength, maxLength, validate, queueValidation, inputRef]);
	useEffect(syncSubmitValidation, [validationMode, submitted, value, queueValidation, inputRef]);

	return {
		touched,
		validation,
		setTouched,
		showFeedback,
		validateOnClear,
		queueValidation,
		validationInvalid,
		shouldValidateBlur,
		resolveErrorMessage,
		validateOnUserInput,
		shouldValidateChange,
		flushValidationTimer,
		runValidationImmediate,
	};
}
