import { type InputSize, inputFieldVariants, inputWrapperVariants } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import { getFieldCaretClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { InputStateEndAdornment } from "@/components/ui/animated/form/input/parts/InputStateEndAdornment.tsx";
import { InputClearAdornment } from "@/components/ui/animated/form/input/parts/InputClearAdornment.tsx";
import { LeftFloatingLabel } from "@/components/ui/animated/form/input/parts/LeftFloatingLabel.tsx";
import { memo, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ChangeEvent, ComponentProps, CSSProperties, FocusEvent } from "react";
import type { VariantProps } from "class-variance-authority";
import type { UseMeasureRef } from "@/types/hooks.ts";

type InputWrapperVariants = VariantProps<typeof inputWrapperVariants>;

export type InputFieldRowProps = {
	variant: InputWrapperVariants["variant"];
	color: InputWrapperVariants["color"];
	size: InputWrapperVariants["size"];
	effectiveRadius: InputWrapperVariants["radius"];
	fullWidth: boolean;
	fieldState: FormControlState;
	isFloatingLeftLabel: boolean;
	hasStartContent: boolean;
	startContent: ReactNode;
	hasEndAdornment: boolean;
	labelContent: ReactNode;
	inputSize: InputSize;
	isLeftFloated: boolean;
	leftLabelInset: number;
	leftLayoutGap: number;
	prefersReducedMotion: boolean | null;
	leftLabelRef: UseMeasureRef<HTMLLabelElement>;
	inputId: string;
	type: ComponentProps<"input">["type"];
	value: string;
	isDisabled: boolean;
	isBusy: boolean;
	isReadOnly: boolean;
	isRequired: boolean;
	minLength?: number;
	maxLength?: number;
	showNativePlaceholder: boolean;
	placeholder: ComponentProps<"input">["placeholder"];
	ariaInvalid: boolean | undefined;
	ariaDescribedBy: string | undefined;
	leftInputStyle: CSSProperties | undefined;
	onChange: (event: ChangeEvent<HTMLInputElement>) => void;
	onFocus: (event: FocusEvent<HTMLInputElement>) => void;
	onBlur: (event: FocusEvent<HTMLInputElement>) => void;
	onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	onKeyUp: (event: KeyboardEvent<HTMLInputElement>) => void;
	inputRef: Ref<HTMLInputElement>;
	isClearable: boolean;
	hasValue: boolean;
	clearLabel: string;
	onClear: () => void;
	endContent: ReactNode;
	inputRest: Omit<
		ComponentProps<"input">,
		| "size"
		| "color"
		| "disabled"
		| "readOnly"
		| "required"
		| "defaultValue"
		| "value"
		| "ref"
		| "type"
		| "id"
		| "placeholder"
		| "onChange"
		| "onBlur"
		| "onFocus"
		| "onKeyDown"
		| "onKeyUp"
		| "aria-invalid"
		| "aria-busy"
		| "aria-describedby"
		| "minLength"
		| "maxLength"
	>;
};

const LEFT_LABEL_END_PADDING_CLASS = { sm: "pe-2", md: "pe-2.5", lg: "pe-3" } as const;

function getInputClassName(
	inputSize: InputSize,
	hasStartContent: boolean,
	hasEndAdornment: boolean,
	fieldState: FormControlState,
	isFloatingLeftLabel: boolean,
): string {
	return cn(
		inputFieldVariants({ size: inputSize, labelInside: false, hasStartContent, hasEndAdornment }),
		getFieldCaretClass(fieldState),
		isFloatingLeftLabel && ["ps-0!", LEFT_LABEL_END_PADDING_CLASS[inputSize]],
		"relative z-1",
	);
}

/**
 * The bordered box: start icon, optional left floating label, the native `<input>`, then the clear button and state glyphs.
 * Memoized on a props bag built by `useInputFieldRowProps`, so chrome-only changes (description, messages) skip it.
 *
 * @example
 * ```tsx
 * <InputFieldRow {...useInputFieldRowProps(args)} />
 * ```
 */
export const InputFieldRow = memo(function InputFieldRow(props: InputFieldRowProps): ReactNode {
	// Props
	const {
		variant,
		color,
		size,
		effectiveRadius,
		fullWidth,
		fieldState,
		isFloatingLeftLabel,
		hasStartContent,
		startContent,
		hasEndAdornment,
		labelContent,
		inputSize,
		isLeftFloated,
		leftLabelInset,
		leftLayoutGap,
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
		showNativePlaceholder,
		placeholder,
		ariaInvalid,
		ariaDescribedBy,
		leftInputStyle,
		onChange,
		onFocus,
		onBlur,
		onKeyDown,
		onKeyUp,
		inputRef,
		isClearable,
		hasValue,
		clearLabel,
		onClear,
		endContent,
		inputRest,
	} = props;

	// Constants
	const showClear = isClearable && hasValue && !isBusy && !isDisabled && fieldState === "idle";
	const showLeftLabel = isFloatingLeftLabel && Boolean(labelContent);
	const inputClassName = getInputClassName(inputSize, hasStartContent, hasEndAdornment, fieldState, isFloatingLeftLabel);

	return (
		<div
			className={cn(inputWrapperVariants({ variant, color, size, radius: effectiveRadius, fullWidth, fieldState }), variant === "underlined" && "rounded-none")}
		>
			{hasStartContent && (
				<span aria-hidden className="flex shrink-0 items-center ps-2.5 text-muted-foreground [&_svg:not([class*='size-'])]:size-4">
					{startContent}
				</span>
			)}

			{showLeftLabel && (
				<LeftFloatingLabel
					inputId={inputId}
					gap={leftLayoutGap}
					inputSize={inputSize}
					fieldState={fieldState}
					labelContent={labelContent}
					isLeftFloated={isLeftFloated}
					leftLabelInset={leftLabelInset}
					labelRef={leftLabelRef}
					prefersReducedMotion={prefersReducedMotion}
				/>
			)}

			<input
				{...inputRest}
				type={type}
				id={inputId}
				ref={inputRef}
				onBlur={onBlur}
				onKeyUp={onKeyUp}
				onKeyDown={onKeyDown}
				data-slot="input"
				onFocus={onFocus}
				onChange={onChange}
				readOnly={isReadOnly}
				required={isRequired}
				minLength={minLength}
				maxLength={maxLength}
				style={leftInputStyle}
				aria-invalid={ariaInvalid}
				disabled={isDisabled || isBusy}
				aria-busy={isBusy || undefined}
				aria-describedby={ariaDescribedBy}
				value={type === "file" ? undefined : value}
				placeholder={showNativePlaceholder ? placeholder : " "}
				className={inputClassName}
			/>

			{isClearable && <InputClearAdornment showClear={showClear} onClear={onClear} clearLabel={clearLabel} prefersReducedMotion={prefersReducedMotion} />}

			<InputStateEndAdornment
				onClear={onClear}
				state={fieldState}
				endContent={endContent}
				clearLabel={clearLabel}
				isClearable={isClearable}
				prefersReducedMotion={prefersReducedMotion}
			/>
		</div>
	);
});
