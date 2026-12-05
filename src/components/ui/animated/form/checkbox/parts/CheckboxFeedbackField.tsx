import { AnimatedFieldErrorMessage, AnimatedFieldSuccessMessage } from "@/components/ui/animated/form/addons/FieldFeedbackMessage.tsx";
import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import Label from "@/components/ui/primitives/label.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";

import type { ReactNode } from "react";

export type CheckboxFeedbackFieldProps = {
	checkbox: ReactNode;
	label: ReactNode;
	labelClassName?: string;
	effectiveState: FormControlState;
	showError: boolean;
	showSuccess: boolean;
	errorId: string;
	successId: string;
	errorMessage: ReactNode;
	successMessage: ReactNode;
	prefersReducedMotion: boolean;
};

/** Checkbox (optionally labelled) stacked above its animated error / success message. */
export function CheckboxFeedbackField(props: CheckboxFeedbackFieldProps): ReactNode {
	// Props
	const { checkbox, label, labelClassName, effectiveState, showError, showSuccess, errorId, successId, errorMessage, successMessage, prefersReducedMotion } =
		props;

	// Constants
	const hasLabel = label !== null && label !== undefined;

	return (
		<div className="flex flex-col">
			{hasLabel ? (
				<Label className={cn(labelClassName, getFieldLabelStateClass(effectiveState))}>
					{checkbox}
					{label}
				</Label>
			) : (
				checkbox
			)}
			<AnimatePresence initial={false}>
				{showError ? <AnimatedFieldErrorMessage key="error" errorId={errorId} message={errorMessage} prefersReducedMotion={prefersReducedMotion} /> : null}
				{showSuccess ? (
					<AnimatedFieldSuccessMessage key="success" successId={successId} message={successMessage} prefersReducedMotion={prefersReducedMotion} />
				) : null}
			</AnimatePresence>
		</div>
	);
}
