import {
	OUTSIDE_LABEL_FLOAT_CLASS,
	OUTSIDE_LABEL_MOTION_TRANSITION,
	OUTSIDE_LABEL_REST_CLASS,
	REDUCED_JUMP,
	type InputSize,
} from "@/components/ui/animated/form/input/shared/input-shared.ts";
import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { m, type TargetAndTransition } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { memo, type ReactNode } from "react";

type OutsideFloatingLabelProps = {
	prefersReducedMotion: boolean | null;
	fieldState: FormControlState;
	animate: TargetAndTransition;
	isOutsideFloated: boolean;
	hasStartContent: boolean;
	hasEndAdornment: boolean;
	labelContent: ReactNode;
	inputSize: InputSize;
	inputId: string;
};

/**
 * `labelPlacement="outside"` label: rests centered inside the field like a placeholder, then floats above it on focus or value.
 * Transform-only (`x` / `y`) so the float never triggers layout.
 *
 * @example
 * ```tsx
 * <OutsideFloatingLabel inputId={id} labelContent="Email" animate={{ y: -3, x: 0 }} isOutsideFloated inputSize="md" fieldState="idle" hasStartContent={false} hasEndAdornment={false} prefersReducedMotion={false} />
 * ```
 */
export const OutsideFloatingLabel = memo(function OutsideFloatingLabel(props: OutsideFloatingLabelProps): ReactNode {
	// Props
	const { inputId, animate, inputSize, fieldState, labelContent, hasStartContent, hasEndAdornment, isOutsideFloated, prefersReducedMotion } = props;

	return (
		<m.label
			initial={false}
			htmlFor={inputId}
			animate={animate}
			transition={prefersReducedMotion ? REDUCED_JUMP : OUTSIDE_LABEL_MOTION_TRANSITION}
			className={cn(
				"origin-start absolute inset-s-2.5 inset-e-2.5 top-0 z-20 cursor-text truncate whitespace-nowrap select-none",
				"transition-colors duration-200 ease-out",
				isOutsideFloated ? OUTSIDE_LABEL_FLOAT_CLASS[inputSize] : OUTSIDE_LABEL_REST_CLASS[inputSize],
				getFieldLabelStateClass(fieldState),
				hasStartContent && "inset-s-9",
				hasEndAdornment && "inset-e-9",
			)}
		>
			{labelContent}
		</m.label>
	);
});
