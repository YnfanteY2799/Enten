import { AnimatedFieldErrorMessage, AnimatedFieldSuccessMessage } from "@/components/ui/animated/form/addons/FieldFeedbackMessage.tsx";
import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { InputFieldRow, type InputFieldRowProps } from "@/components/ui/animated/form/input/parts/InputFieldRow.tsx";
import { InputLabelPlacement } from "@/components/ui/animated/form/input/parts/InputLabelPlacement.tsx";
import { AnimatedHeightReveal } from "@/components/ui/animated/form/addons/AnimatedHeightReveal.tsx";
import { AnimatePresence } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { UseInputLabelLayoutResult } from "@/components/ui/animated/form/input/parts/useInputLabelLayout.tsx";
import type { ReactNode } from "react";

type InputFieldChromeProps = {
	fullWidth: boolean;
	className: string | undefined;
	label: ReactNode;
	layout: Pick<
		UseInputLabelLayoutResult,
		| "isOutsideTopLabel"
		| "isOutsideLeftLabel"
		| "isFloatingOutsideLabel"
		| "labelContent"
		| "outsideLayout"
		| "inputSize"
		| "outsideLabelAnimate"
		| "hasStartContent"
		| "isOutsideFloated"
	>;
	effectiveState: FormControlState;
	inputId: string;
	fieldRowProps: InputFieldRowProps;
	hasEndAdornment: boolean;
	prefersReducedMotion: boolean | null;
	description: ReactNode;
	descriptionId: string;
	showCapsLock: boolean;
	capsLockId: string;
	showError: boolean;
	showSuccess: boolean;
	errorId: string;
	successId: string;
	resolvedError: ReactNode;
	successMessage: ReactNode;
};

/**
 * Everything around the field row: the static top label, label placement shell, description,
 * and the Caps Lock / error / success messages that reveal under the field.
 *
 * @example
 * ```tsx
 * <InputFieldChrome fieldRowProps={rowProps} label="Email" labelContent="Email" isOutsideTopLabel showError={false} {...ids} />
 * ```
 */
export function InputFieldChrome(props: InputFieldChromeProps): ReactNode {
	// Props
	const {
		fullWidth,
		className,
		label,
		layout,
		effectiveState,
		inputId,
		fieldRowProps,
		hasEndAdornment,
		prefersReducedMotion,
		description,
		descriptionId,
		showCapsLock,
		capsLockId,
		showError,
		showSuccess,
		errorId,
		successId,
		resolvedError,
		successMessage,
	} = props;

	// Constants
	const {
		isOutsideTopLabel,
		isOutsideLeftLabel,
		isFloatingOutsideLabel,
		labelContent,
		outsideLayout,
		inputSize,
		outsideLabelAnimate,
		hasStartContent,
		isOutsideFloated,
	} = layout;
	const showTopLabel = isOutsideTopLabel && Boolean(labelContent);
	const hasDescription = Boolean(description);

	return (
		<div className={cn("group/input flex flex-col", fullWidth && "w-full", className)}>
			<div className="flex flex-col gap-1.5">
				{showTopLabel && (
					<label
						htmlFor={inputId}
						className={cn("text-sm font-medium", getFieldLabelStateClass(effectiveState), effectiveState === "idle" && "text-foreground")}
					>
						{labelContent}
					</label>
				)}

				<InputLabelPlacement
					fieldRow={<InputFieldRow {...fieldRowProps} />}
					fullWidth={fullWidth}
					isOutsideLeftLabel={isOutsideLeftLabel}
					isFloatingOutsideLabel={isFloatingOutsideLabel}
					label={label}
					labelContent={labelContent}
					effectiveState={effectiveState}
					inputId={inputId}
					outsideLayout={outsideLayout}
					inputSize={inputSize}
					outsideLabelAnimate={outsideLabelAnimate}
					hasStartContent={hasStartContent}
					hasEndAdornment={hasEndAdornment}
					isOutsideFloated={isOutsideFloated}
					prefersReducedMotion={prefersReducedMotion}
				/>

				{hasDescription && (
					<p id={descriptionId} className="text-sm text-muted-foreground">
						{description}
					</p>
				)}
			</div>

			<AnimatePresence initial={false}>
				{showCapsLock && (
					<AnimatedHeightReveal key="caps-lock">
						<p id={capsLockId} role="status" className="pt-1.5 text-sm text-amber-700 dark:text-amber-400">
							Caps Lock is on
						</p>
					</AnimatedHeightReveal>
				)}
				{showError && <AnimatedFieldErrorMessage errorId={errorId} message={resolvedError} prefersReducedMotion={prefersReducedMotion} />}
				{showSuccess && <AnimatedFieldSuccessMessage successId={successId} message={successMessage} prefersReducedMotion={prefersReducedMotion} />}
			</AnimatePresence>
		</div>
	);
}
