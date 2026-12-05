import { useMemo, type ChangeEvent, type ComponentProps, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";

import type { InputSize, inputWrapperVariants } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import type { InputFieldRowProps } from "@/components/ui/animated/form/input/parts/InputFieldRow.tsx";
import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import type { VariantProps } from "class-variance-authority";
import type { UseMeasureRef } from "@/types/hooks.ts";

type Wrapper = VariantProps<typeof inputWrapperVariants>;

type UseInputFieldRowPropsArgs = {
	variant: Wrapper["variant"];
	color: Wrapper["color"];
	size: Wrapper["size"];
	effectiveRadius: Wrapper["radius"];
	fullWidth: boolean;
	effectiveState: FormControlState;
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
	minLength: number | undefined;
	maxLength: number | undefined;
	showNativePlaceholder: boolean;
	placeholder: ComponentProps<"input">["placeholder"];
	ariaInvalid: boolean | undefined;
	ariaDescribedBy: string | undefined;
	leftInputStyle: CSSProperties | undefined;
	handleChange: (event: ChangeEvent<HTMLInputElement>) => void;
	handleFocus: (event: FocusEvent<HTMLInputElement>) => void;
	handleBlur: (event: FocusEvent<HTMLInputElement>) => void;
	handleKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	handleKeyUp: (event: KeyboardEvent<HTMLInputElement>) => void;
	mergedRef: Ref<HTMLInputElement>;
	isClearable: boolean;
	clearLabel: string;
	handleClear: () => void;
	endContent: ReactNode;
	inputRest: InputFieldRowProps["inputRest"];
};

/** Builds the memoized props bag for `InputFieldRow`, so the row only re-renders when one of its own inputs changes. */
export default function useInputFieldRowProps(args: UseInputFieldRowPropsArgs): InputFieldRowProps {
	return useMemo(
		(): InputFieldRowProps => ({
			variant: args.variant,
			color: args.color,
			size: args.size,
			effectiveRadius: args.effectiveRadius,
			fullWidth: args.fullWidth,
			fieldState: args.effectiveState,
			isFloatingLeftLabel: args.isFloatingLeftLabel,
			hasStartContent: args.hasStartContent,
			startContent: args.startContent,
			hasEndAdornment: args.hasEndAdornment,
			labelContent: args.labelContent,
			inputSize: args.inputSize,
			isLeftFloated: args.isLeftFloated,
			leftLabelInset: args.leftLabelInset,
			leftLayoutGap: args.leftLayoutGap,
			prefersReducedMotion: args.prefersReducedMotion,
			leftLabelRef: args.leftLabelRef,
			inputId: args.inputId,
			type: args.type,
			value: args.value,
			isDisabled: args.isDisabled,
			isBusy: args.isBusy,
			isReadOnly: args.isReadOnly,
			isRequired: args.isRequired,
			minLength: args.minLength,
			maxLength: args.maxLength,
			showNativePlaceholder: args.showNativePlaceholder,
			placeholder: args.placeholder,
			ariaInvalid: args.ariaInvalid,
			ariaDescribedBy: args.ariaDescribedBy,
			leftInputStyle: args.leftInputStyle,
			onChange: args.handleChange,
			onFocus: args.handleFocus,
			onBlur: args.handleBlur,
			onKeyDown: args.handleKeyDown,
			onKeyUp: args.handleKeyUp,
			inputRef: args.mergedRef,
			isClearable: args.isClearable,
			hasValue: args.value.length > 0,
			clearLabel: args.clearLabel,
			onClear: args.handleClear,
			endContent: args.endContent,
			inputRest: args.inputRest,
		}),
		[
			args.variant,
			args.color,
			args.size,
			args.effectiveRadius,
			args.fullWidth,
			args.effectiveState,
			args.isFloatingLeftLabel,
			args.hasStartContent,
			args.startContent,
			args.hasEndAdornment,
			args.labelContent,
			args.inputSize,
			args.isLeftFloated,
			args.leftLabelInset,
			args.leftLayoutGap,
			args.prefersReducedMotion,
			args.leftLabelRef,
			args.inputId,
			args.type,
			args.value,
			args.isDisabled,
			args.isBusy,
			args.isReadOnly,
			args.isRequired,
			args.minLength,
			args.maxLength,
			args.showNativePlaceholder,
			args.placeholder,
			args.ariaInvalid,
			args.ariaDescribedBy,
			args.leftInputStyle,
			args.handleChange,
			args.handleFocus,
			args.handleBlur,
			args.handleKeyDown,
			args.handleKeyUp,
			args.mergedRef,
			args.isClearable,
			args.clearLabel,
			args.handleClear,
			args.endContent,
			args.inputRest,
		],
	);
}
