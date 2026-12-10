import { DEFAULT_CLEAR_LABEL, LEFT_TEXT_EXTRA_CH, getFieldChromeFlags } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import useInputLabelLayout, { type InputLabelPlacementName } from "@/components/ui/animated/form/input/parts/useInputLabelLayout.tsx";
import useInputFieldHandlers from "@/components/ui/animated/form/input/parts/useInputFieldHandlers.ts";
import useInputFieldRowProps from "@/components/ui/animated/form/input/parts/useInputFieldRowProps.ts";
import useFormControlState from "@/components/ui/animated/form/addons/use-form-control-state.ts";
import useStableInputRest from "@/components/ui/animated/form/input/parts/useStableInputRest.ts";
import useFieldValidation from "@/components/ui/animated/form/input/shared/useFieldValidation.ts";
import { InputFieldChrome } from "@/components/ui/animated/form/input/parts/InputFieldChrome.tsx";
import { memo, useId, useMemo, useRef, useState } from "react";
import useMergedRefs from "@/utils/hooks/useMergedRefs.ts";
import useMeasure from "@/utils/hooks/useMeasure.ts";
import { useReducedMotion } from "motion/react";

import type { inputWrapperVariants, InputValidationMode, InputValidationResult } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import type { VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode, Ref } from "react";

export type InputProps = Omit<ComponentProps<"input">, "size" | "color" | "disabled" | "readOnly" | "required" | "defaultValue" | "value" | "ref"> &
	Omit<VariantProps<typeof inputWrapperVariants>, "fieldState"> & {
		ref?: Ref<HTMLInputElement>;
		label?: ReactNode;
		description?: ReactNode;
		labelPlacement?: InputLabelPlacementName;
		startContent?: ReactNode;
		endContent?: ReactNode;
		isDisabled?: boolean;
		isReadOnly?: boolean;
		/** When `true`, the field must have a value before the form can be submitted. */
		isRequired?: boolean;
		state?: FormControlState;
		isClearable?: boolean;
		errorMessage?: ReactNode | ((result: InputValidationResult) => ReactNode);
		successMessage?: ReactNode;
		/** Fires when the field resets success feedback after the user edits the value. */
		onStateChange?: (state: FormControlState) => void;
		/** Return `true`/`false`, an error string, or `null`/`undefined` to defer to native input constraints. */
		validate?: (value: string) => boolean | string | null | undefined;
		/** Controlled value. Safe to spread RHF `field`. */
		value?: string;
		/** Uncontrolled initial value. */
		defaultValue?: string;
		/** Fires with the new value on every edit and on clear. */
		onValueChange?: (value: string) => void;
		onClear?: () => void;
		clearLabel?: string;
		/** Extra `ch` units added to left text inset when `labelPlacement="left"`. */
		textInsetCh?: number;
		className?: string;
		type?: ComponentProps<"input">["type"];
		minLength?: number;
		maxLength?: number;
		/** When to run validation and show errors. Default `onTouched`. */
		validationMode?: InputValidationMode;
		/** Set `true` after form submit when `validationMode="onSubmit"`. */
		submitted?: boolean;
		/** Fires when validation result changes (after a validation run). */
		onValidationChange?: (isValid: boolean, value: string) => void;
		/** FormStepper field bag. Chrome uses `state` / `errorMessage` — not a DOM attribute. */
		invalid?: boolean;
		/** Warn while focused when Caps Lock is on. Defaults to on for `type="password"`. */
		capsLockWarning?: boolean;
	};

function InputRoot(props: InputProps): ReactNode {
	// Props
	const {
		ref,
		className,
		variant = "bordered",
		color = "default",
		size = "md",
		radius = "md",
		fullWidth = true,
		label,
		description,
		labelPlacement = "outside-top",
		startContent,
		endContent,
		isDisabled = false,
		isReadOnly = false,
		isRequired = false,
		state: stateProp = "idle",
		isClearable = false,
		errorMessage,
		successMessage,
		onStateChange,
		validate,
		value: valueProp,
		defaultValue = "",
		onValueChange,
		onClear,
		clearLabel = DEFAULT_CLEAR_LABEL,
		textInsetCh = LEFT_TEXT_EXTRA_CH,
		onChange,
		onBlur,
		onFocus,
		placeholder,
		type = "text",
		validationMode = "onTouched",
		submitted = false,
		onValidationChange,
		minLength,
		maxLength,
		id: idProp,
		invalid: _invalid,
		"aria-describedby": ariaDescribedByProp,
		capsLockWarning,
		onKeyDown,
		onKeyUp,
		...rest
	} = props;

	// Refs
	const inputRef = useRef<HTMLInputElement | null>(null);

	// State
	const [isFocused, setIsFocused] = useState<boolean>(false);
	const [uncontrolledValue, setUncontrolledValue] = useState<string>(defaultValue);
	const [capsLock, setCapsLock] = useState<boolean>(false);

	// Hooks
	const prefersReducedMotion = Boolean(useReducedMotion());
	const mergedRef = useMergedRefs(inputRef, ref);
	const [leftLabelRef, leftLabelRect] = useMeasure<HTMLLabelElement>();
	const inputRest = useStableInputRest(rest);
	const generatedId = useId();

	// Constants
	const inputId = idProp ?? generatedId;
	const descriptionId = `${inputId}-description`;
	const capsLockId = `${inputId}-capslock`;
	const errorId = `${inputId}-error`;
	const successId = `${inputId}-success`;
	const capsLockEnabled = capsLockWarning ?? type === "password";
	const isControlled = valueProp !== undefined;
	const value = isControlled ? valueProp : uncontrolledValue;
	const effectiveRadius = variant === "underlined" ? "none" : radius;
	const isFullWidth = fullWidth !== false;

	// Dependant Hooks
	const validation = useFieldValidation({ value, validate, inputRef, minLength, maxLength, submitted, isRequired, validationMode, onValidationChange });
	const { effectiveState, isBusy, dismissSuccessOnEdit } = useFormControlState({
		state: stateProp,
		validationInvalid: validation.validationInvalid,
		onStateChange,
	});
	const resolvedError = validation.resolveErrorMessage(errorMessage);
	const { ariaInvalid, showError, showSuccess, showCapsLock, hasEndAdornment } = getFieldChromeFlags({
		effectiveState,
		resolvedError,
		successMessage,
		capsLockActive: capsLockEnabled && capsLock,
		isFocused,
		isDisabled,
		isClearable,
		endContent,
	});
	const layout = useInputLabelLayout({
		label,
		labelPlacement,
		size,
		startContent,
		isFocused,
		value,
		placeholder: typeof placeholder === "string" ? placeholder : undefined,
		stateProp,
		isRequired,
		prefersReducedMotion,
		leftLabelWidth: leftLabelRect.width,
		textInsetCh,
		effectiveState,
	});
	const handlers = useInputFieldHandlers({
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
	});

	// Memoized Constants
	const ariaDescribedBy = useMemo((): string | undefined => {
		const ids = [
			ariaDescribedByProp,
			description ? descriptionId : undefined,
			showCapsLock ? capsLockId : undefined,
			showError ? errorId : undefined,
			showSuccess ? successId : undefined,
		].filter((id: string | undefined): id is string => id !== undefined && id.length > 0);
		return ids.length > 0 ? ids.join(" ") : undefined;
	}, [ariaDescribedByProp, description, descriptionId, showCapsLock, capsLockId, showError, errorId, showSuccess, successId]);

	const fieldRowProps = useInputFieldRowProps({
		variant,
		color,
		size,
		effectiveRadius,
		fullWidth: isFullWidth,
		effectiveState,
		isFloatingLeftLabel: layout.isFloatingLeftLabel,
		hasStartContent: layout.hasStartContent,
		startContent,
		hasEndAdornment,
		labelContent: layout.labelContent,
		inputSize: layout.inputSize,
		isLeftFloated: layout.isLeftFloated,
		leftLabelInset: layout.leftLabelInset,
		leftLayoutGap: layout.leftLayoutGap,
		prefersReducedMotion,
		leftLabelRef,
		inputId,
		type,
		value,
		isDisabled,
		isBusy,
		isReadOnly,
		isRequired,
		minLength,
		maxLength,
		showNativePlaceholder: layout.showNativePlaceholder,
		placeholder,
		ariaInvalid,
		ariaDescribedBy,
		leftInputStyle: layout.leftInputStyle,
		handleChange: handlers.handleChange,
		handleFocus: handlers.handleFocus,
		handleBlur: handlers.handleBlur,
		handleKeyDown: handlers.handleKeyDown,
		handleKeyUp: handlers.handleKeyUp,
		mergedRef,
		isClearable,
		clearLabel,
		handleClear: handlers.handleClear,
		endContent,
		inputRest,
	});

	return (
		<InputFieldChrome
			fullWidth={isFullWidth}
			className={className}
			label={label}
			layout={layout}
			effectiveState={effectiveState}
			inputId={inputId}
			fieldRowProps={fieldRowProps}
			hasEndAdornment={hasEndAdornment}
			prefersReducedMotion={prefersReducedMotion}
			description={description}
			descriptionId={descriptionId}
			showCapsLock={showCapsLock}
			capsLockId={capsLockId}
			showError={showError}
			showSuccess={showSuccess}
			errorId={errorId}
			successId={successId}
			resolvedError={resolvedError}
			successMessage={successMessage}
		/>
	);
}

/**
 * Text field with four label placements, clear button, loading / success / error chrome, and built-in validation.
 * Traps: with `labelPlacement="outside"` a `placeholder` keeps the label floated; `onValueChange` also fires on clear;
 * errors only show once the field is touched unless `validationMode` says otherwise.
 *
 * @example
 * ```tsx
 * <Input label="Download folder" labelPlacement="outside-top" value={folder} onValueChange={setFolder} isClearable startContent={<FolderIcon />} />
 * ```
 */
const Input = memo(InputRoot);

export default Input;

// Re-Exports
export type { InputLabelPlacementName, InputValidationMode, InputValidationResult };
