import { useCallback, type ChangeEvent, type Dispatch, type FocusEvent, type KeyboardEvent, type RefObject, type SetStateAction } from "react";

import type { UseFieldValidationResult } from "@/components/ui/animated/form/input/shared/useFieldValidation.ts";

type UseInputFieldHandlersArgs = {
	inputRef: RefObject<HTMLInputElement | null>;
	isControlled: boolean;
	setUncontrolledValue: Dispatch<SetStateAction<string>>;
	onValueChange: ((value: string) => void) | undefined;
	onChange: ((event: ChangeEvent<HTMLInputElement>) => void) | undefined;
	onBlur: ((event: FocusEvent<HTMLInputElement>) => void) | undefined;
	onFocus: ((event: FocusEvent<HTMLInputElement>) => void) | undefined;
	onKeyDown: ((event: KeyboardEvent<HTMLInputElement>) => void) | undefined;
	onKeyUp: ((event: KeyboardEvent<HTMLInputElement>) => void) | undefined;
	onClear: (() => void) | undefined;
	validation: Pick<
		UseFieldValidationResult,
		"shouldValidateChange" | "shouldValidateBlur" | "validateOnUserInput" | "validateOnClear" | "flushValidationTimer" | "runValidationImmediate" | "setTouched"
	>;
	value: string;
	dismissSuccessOnEdit: () => void;
	setIsFocused: Dispatch<SetStateAction<boolean>>;
	setCapsLock: Dispatch<SetStateAction<boolean>>;
	capsLockEnabled: boolean;
};

type UseInputFieldHandlersResult = {
	handleChange: (event: ChangeEvent<HTMLInputElement>) => void;
	handleFocus: (event: FocusEvent<HTMLInputElement>) => void;
	handleBlur: (event: FocusEvent<HTMLInputElement>) => void;
	handleKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	handleKeyUp: (event: KeyboardEvent<HTMLInputElement>) => void;
	handleClear: () => void;
};

/**
 * Lets `onChange` consumers that read `event.target.value` (RHF `{...field}`) see the cleared value.
 * Writes through the node's prototype setter so React's value tracker is not told the value changed.
 */
function emitClearedChange(onChange: ((event: ChangeEvent<HTMLInputElement>) => void) | undefined, input: HTMLInputElement): void {
	if (!onChange) return;
	Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set?.call(input, "");
	onChange({ target: input, currentTarget: input } as ChangeEvent<HTMLInputElement>);
}

/**
 * Change / focus / blur / clear / Caps Lock handlers for Input.
 */
export default function useInputFieldHandlers(args: UseInputFieldHandlersArgs): UseInputFieldHandlersResult {
	// Arguments
	const {
		inputRef,
		isControlled,
		setUncontrolledValue,
		onValueChange,
		onChange,
		onBlur,
		onFocus,
		onKeyDown,
		onKeyUp,
		onClear,
		validation,
		value,
		dismissSuccessOnEdit,
		setIsFocused,
		setCapsLock,
		capsLockEnabled,
	} = args;
	const { shouldValidateChange, shouldValidateBlur, validateOnUserInput, validateOnClear, flushValidationTimer, runValidationImmediate, setTouched } =
		validation;

	// Memoized Functions
	const handleChange = useCallback(
		(event: ChangeEvent<HTMLInputElement>): void => {
			const nextValue = event.target.value;
			dismissSuccessOnEdit();
			if (!isControlled) setUncontrolledValue(nextValue);
			onValueChange?.(nextValue);
			onChange?.(event);
			if (shouldValidateChange) validateOnUserInput(nextValue, event.target);
		},
		[onChange, shouldValidateChange, validateOnUserInput, isControlled, onValueChange, dismissSuccessOnEdit, setUncontrolledValue],
	);

	const handleFocus = useCallback(
		(event: FocusEvent<HTMLInputElement>): void => {
			setIsFocused(true);
			onFocus?.(event);
		},
		[onFocus, setIsFocused],
	);

	const handleBlur = useCallback(
		(event: FocusEvent<HTMLInputElement>): void => {
			setIsFocused(false);
			setTouched(true);
			if (shouldValidateBlur) {
				flushValidationTimer();
				runValidationImmediate(value, event.target);
			}
			setCapsLock(false);
			onBlur?.(event);
		},
		[runValidationImmediate, flushValidationTimer, onBlur, shouldValidateBlur, value, setTouched, setIsFocused, setCapsLock],
	);

	const handleKeyDown = useCallback(
		(event: KeyboardEvent<HTMLInputElement>): void => {
			if (capsLockEnabled) setCapsLock(event.getModifierState("CapsLock"));
			onKeyDown?.(event);
		},
		[capsLockEnabled, onKeyDown, setCapsLock],
	);

	const handleKeyUp = useCallback(
		(event: KeyboardEvent<HTMLInputElement>): void => {
			if (capsLockEnabled) setCapsLock(event.getModifierState("CapsLock"));
			onKeyUp?.(event);
		},
		[capsLockEnabled, onKeyUp, setCapsLock],
	);

	/** Clear the value, notify, then focus and revalidate against the empty field. */
	const handleClear = useCallback((): void => {
		const input = inputRef.current;
		const shouldValidate = shouldValidateChange || shouldValidateBlur;

		dismissSuccessOnEdit();
		if (!isControlled) setUncontrolledValue("");
		onValueChange?.("");
		onClear?.();

		if (input) emitClearedChange(onChange, input);
		if (shouldValidate) validateOnClear(input);
		input?.focus();
	}, [
		isControlled,
		onValueChange,
		onClear,
		onChange,
		shouldValidateChange,
		shouldValidateBlur,
		validateOnClear,
		dismissSuccessOnEdit,
		setUncontrolledValue,
		inputRef,
	]);

	return { handleChange, handleFocus, handleBlur, handleKeyDown, handleKeyUp, handleClear };
}
