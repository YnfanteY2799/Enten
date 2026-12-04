import { AnimatedFieldErrorMessage, AnimatedFieldSuccessMessage } from "@/components/ui/animated/form/addons/FieldFeedbackMessage.tsx";
import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import TextShimmer from "@/components/ui/animated/surface/text/Shimmer.tsx";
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
	const labelClassName = cn("text-sm font-medium", getFieldLabelStateClass(effectiveState), effectiveState === "idle" && "text-foreground");
	const labelNode =
		hasCopy && typeof label === "string" && isBusy && !prefersReducedMotion ? (
			<TextShimmer as="span" className={labelClassName}>
				{label}
			</TextShimmer>
		) : hasCopy ? (
			<span className={labelClassName}>{label}</span>
		) : null;

	const copy =
		hasCopy || hasDescription ? (
			<label htmlFor={id} className={cn("min-w-0 cursor-pointer select-none", isDisabled && "cursor-not-allowed opacity-60", readOnly && "cursor-default")}>
				<span className="flex flex-col gap-0.5">
					{labelNode}
					{hasDescription ? (
						<p id={descriptionId} className="text-sm text-muted-foreground">
							{description}
						</p>
					) : null}
				</span>
			</label>
		) : null;

	if (!copy && !hasFeedback) return <span className={cn("inline-flex", className)}>{control}</span>;

	return (
		<div className={cn("flex flex-col", className)}>
			{layout === "between" ? (
				<div className="flex w-full items-center justify-between gap-4">
					{copy}
					{control}
				</div>
			) : (
				<div className={cn("inline-flex items-center gap-3", labelSide === "start" && "flex-row-reverse")}>
					{control}
					{copy}
				</div>
			)}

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
