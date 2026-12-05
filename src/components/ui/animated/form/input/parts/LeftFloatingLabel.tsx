import {
	MOTION_TRANSITION,
	REDUCED_JUMP,
	OUTSIDE_LABEL_FLOAT_CLASS,
	OUTSIDE_LABEL_REST_CLASS,
	type InputSize,
} from "@/components/ui/animated/form/input/shared/input-shared.ts";
import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { memo, useMemo, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { UseMeasureRef } from "@/types/hooks.ts";

type LeftFloatingLabelProps = {
	labelRef: UseMeasureRef<HTMLLabelElement>;
	prefersReducedMotion: boolean | null;
	fieldState: FormControlState;
	labelContent: ReactNode;
	isLeftFloated: boolean;
	leftLabelInset: number;
	inputSize: InputSize;
	inputId: string;
	gap: number;
};

/**
 * `labelPlacement="left"` label: rests inside the field, then slides out past its left edge once the field has focus or a value.
 * Measured through `labelRef` so the input can reserve exactly the label's width.
 *
 * @example
 * ```tsx
 * <LeftFloatingLabel inputId={id} labelRef={ref} labelContent="Username" isLeftFloated={false} leftLabelInset={10} gap={8} inputSize="md" fieldState="idle" prefersReducedMotion={false} />
 * ```
 */
export const LeftFloatingLabel = memo(function LeftFloatingLabel(props: LeftFloatingLabelProps): ReactNode {
	// Props
	const { inputId, labelContent, inputSize, isLeftFloated, fieldState, prefersReducedMotion, leftLabelInset, gap, labelRef } = props;

	// Memoized Constants
	const animate = useMemo(
		() => (isLeftFloated ? { left: 0, x: `calc(-100% - ${gap}px)`, top: "50%", y: "-50%" } : { left: leftLabelInset, x: 0, top: "50%", y: "-50%" }),
		[gap, isLeftFloated, leftLabelInset],
	);

	return (
		<m.label
			ref={labelRef}
			htmlFor={inputId}
			initial={false}
			animate={animate}
			transition={prefersReducedMotion ? REDUCED_JUMP : MOTION_TRANSITION}
			className={cn(
				"origin-start absolute z-20 cursor-text whitespace-nowrap transition-colors duration-200 ease-out select-none",
				isLeftFloated ? OUTSIDE_LABEL_FLOAT_CLASS[inputSize] : OUTSIDE_LABEL_REST_CLASS[inputSize],
				getFieldLabelStateClass(fieldState),
			)}
		>
			{labelContent}
		</m.label>
	);
});
