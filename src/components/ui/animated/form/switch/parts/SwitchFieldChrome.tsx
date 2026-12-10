import { AnimatedFieldErrorMessage, AnimatedFieldSuccessMessage } from "@/components/ui/animated/form/addons/FieldFeedbackMessage.tsx";
import { SwitchFieldCopy } from "@/components/ui/animated/form/switch/parts/SwitchFieldCopy.tsx";
import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";

import type { ReactNode } from "react";

export type SwitchFieldChromeProps = {
	control: ReactNode;
	className?: string;
	id: string;
	label?: ReactNode;
	description?: ReactNode;
	descriptionId?: string;
	layout: "inline" | "between";
	labelSide: "start" | "end";
	effectiveState: FormControlState;
	showError: boolean;
	showSuccess: boolean;
	errorId: string;
	successId: string;
	errorMessage?: ReactNode;
	successMessage?: ReactNode;
	prefersReducedMotion: boolean;
	isBusy: boolean;
	isDisabled: boolean;
	readOnly: boolean;
};

export function SwitchFieldChrome(props: SwitchFieldChromeProps): ReactNode {
	// Props
	const {
		control,
		className,
		id,
		label,
		description,
		descriptionId,
		layout,
		labelSide,
		effectiveState,
		showError,
		showSuccess,
		errorId,
		successId,
		errorMessage,
		successMessage,
		prefersReducedMotion,
		isBusy,
		isDisabled,
		readOnly,
	} = props;

	// Constants
	const hasCopy = label !== null && label !== undefined;
	const hasDescription = description !== null && description !== undefined;
	const hasFeedback = showError || showSuccess;
	const copy =
		hasCopy || hasDescription ? (
			<SwitchFieldCopy
				id={id}
				label={label}
				description={description}
				descriptionId={descriptionId}
				effectiveState={effectiveState}
				prefersReducedMotion={prefersReducedMotion}
				isBusy={isBusy}
				isDisabled={isDisabled}
				readOnly={readOnly}
			/>
		) : null;

	if (!copy && !hasFeedback) return <span className={cn("inline-flex", className)}>{control}</span>;

	const row =
		layout === "between" ? (
			<div className="flex w-full items-center justify-between gap-4">
				{copy}
				{control}
			</div>
		) : (
			<div className={cn("inline-flex items-center gap-3", labelSide === "start" && "flex-row-reverse")}>
				{control}
				{copy}
			</div>
		);

	return (
		<div className={cn("flex flex-col", className)}>
			{row}
			<AnimatePresence initial={false}>
				{showError && errorMessage ? (
					<AnimatedFieldErrorMessage key="error" errorId={errorId} message={errorMessage} prefersReducedMotion={prefersReducedMotion} />
				) : null}
				{showSuccess && successMessage ? (
					<AnimatedFieldSuccessMessage key="success" successId={successId} message={successMessage} prefersReducedMotion={prefersReducedMotion} />
				) : null}
			</AnimatePresence>
		</div>
	);
}
