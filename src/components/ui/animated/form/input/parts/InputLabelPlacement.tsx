import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { OutsideFloatingLabel } from "@/components/ui/animated/form/input/parts/OutsideFloatingLabel.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { OUTSIDE_LABEL_LAYOUT, InputSize } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import type { TargetAndTransition } from "motion/react";
import type { ReactNode } from "react";

type InputLabelPlacementProps = {
	fieldRow: ReactNode;
	fullWidth: boolean;
	isOutsideLeftLabel: boolean;
	isFloatingOutsideLabel: boolean;
	label: ReactNode;
	labelContent: ReactNode;
	effectiveState: FormControlState;
	inputId: string;
	outsideLayout: (typeof OUTSIDE_LABEL_LAYOUT)[InputSize];
	inputSize: InputSize;
	outsideLabelAnimate: TargetAndTransition;
	hasStartContent: boolean;
	hasEndAdornment: boolean;
	isOutsideFloated: boolean;
	prefersReducedMotion: boolean | null;
};

/**
 * Where the field row sits relative to its label: beside it (`outside-left`), under a floating outside label (`outside`), or alone.
 *
 * @example
 * ```tsx
 * <InputLabelPlacement fieldRow={<InputFieldRow {...rowProps} />} isOutsideLeftLabel label="Language" labelContent="Language" {...layout} />
 * ```
 */
export function InputLabelPlacement(props: InputLabelPlacementProps): ReactNode {
	// Props
	const {
		fieldRow,
		fullWidth,
		isOutsideLeftLabel,
		isFloatingOutsideLabel,
		label,
		labelContent,
		effectiveState,
		inputId,
		outsideLayout,
		inputSize,
		outsideLabelAnimate,
		hasStartContent,
		hasEndAdornment,
		isOutsideFloated,
		prefersReducedMotion,
	} = props;

	// Constants
	const hasLabel = Boolean(label);
	const hasLabelContent = Boolean(labelContent);

	if (isOutsideLeftLabel && hasLabel) {
		return (
			<div className="flex items-center gap-3">
				{hasLabelContent && (
					<label
						htmlFor={inputId}
						className={cn(
							"w-full max-w-28 shrink-0 text-sm font-medium sm:max-w-32",
							getFieldLabelStateClass(effectiveState),
							effectiveState === "idle" && "text-foreground",
						)}
					>
						{labelContent}
					</label>
				)}
				<div className={cn("min-w-0 flex-1", !fullWidth && "w-auto")}>{fieldRow}</div>
			</div>
		);
	}

	if (isFloatingOutsideLabel && hasLabel) {
		return (
			<div className="relative w-full min-w-0 overflow-visible" style={{ paddingTop: outsideLayout.padding, marginTop: -outsideLayout.padding }}>
				{hasLabelContent && (
					<OutsideFloatingLabel
						inputId={inputId}
						inputSize={inputSize}
						labelContent={labelContent}
						fieldState={effectiveState}
						animate={outsideLabelAnimate}
						hasStartContent={hasStartContent}
						hasEndAdornment={hasEndAdornment}
						isOutsideFloated={isOutsideFloated}
						prefersReducedMotion={prefersReducedMotion}
					/>
				)}
				{fieldRow}
			</div>
		);
	}

	return fieldRow;
}
