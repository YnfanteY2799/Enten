import TextShimmer from "@/components/ui/animated/surface/text/Shimmer.tsx";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import {
	INLINE_START_ADDON_RESERVE_PX,
	getOutsideLabelFloatAnimate,
	getOutsideLabelRestAnimate,
	estimateLabelWidthPx,
	OUTSIDE_LABEL_LAYOUT,
	LEFT_LABEL_LAYOUT,
	resolveInputSize,
	getOutsideLabelX,
	type InputSize,
} from "@/components/ui/animated/form/input/shared/input-shared.ts";

import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import type { TargetAndTransition } from "motion/react";

export type InputLabelPlacementName = "outside" | "outside-left" | "outside-top" | "left";

type UseInputLabelLayoutArgs = {
	label: ReactNode;
	labelPlacement: InputLabelPlacementName;
	size: "sm" | "md" | "lg" | null | undefined;
	startContent: ReactNode;
	isFocused: boolean;
	value: string;
	placeholder: string | undefined;
	stateProp: FormControlState;
	isRequired: boolean;
	prefersReducedMotion: boolean;
	leftLabelWidth: number;
	textInsetCh: number;
	effectiveState: FormControlState;
};

export type UseInputLabelLayoutResult = {
	isFloatingOutsideLabel: boolean;
	isFloatingLeftLabel: boolean;
	isOutsideTopLabel: boolean;
	isOutsideLeftLabel: boolean;
	isOutsideFloated: boolean;
	isLeftFloated: boolean;
	showNativePlaceholder: boolean;
	hasStartContent: boolean;
	inputSize: InputSize;
	outsideLayout: (typeof OUTSIDE_LABEL_LAYOUT)[InputSize];
	leftLabelInset: number;
	leftLayoutGap: number;
	labelContent: ReactNode;
	outsideLabelAnimate: TargetAndTransition;
	leftInputStyle: CSSProperties | undefined;
};

type LabelFlags = Pick<
	UseInputLabelLayoutResult,
	"isFloatingOutsideLabel" | "isFloatingLeftLabel" | "isOutsideTopLabel" | "isOutsideLeftLabel" | "isOutsideFloated" | "isLeftFloated" | "showNativePlaceholder"
>;

function getLabelFlags(
	labelPlacement: InputLabelPlacementName,
	isFocused: boolean,
	value: string,
	placeholder: string | undefined,
	stateProp: FormControlState,
): LabelFlags {
	const isFloatingOutsideLabel = labelPlacement === "outside";
	const isFloatingLeftLabel = labelPlacement === "left";
	const isOutsideTopLabel = labelPlacement === "outside-top";
	const isOutsideLeftLabel = labelPlacement === "outside-left";
	const hasFloatingLabel = isFloatingOutsideLabel || isFloatingLeftLabel;
	const hasPlaceholder = typeof placeholder === "string" && placeholder.length > 0;
	const isFloating = hasFloatingLabel && (isFocused || value.length > 0);
	// ponytail: placeholder + floating label → label stays out; placeholder fills the field instead
	const isOutsideFloated = isFloatingOutsideLabel && (isFloating || hasPlaceholder || stateProp === "error");
	const isLeftFloated = isFloatingLeftLabel && (isFloating || hasPlaceholder);
	const showNativePlaceholder = isOutsideTopLabel || isOutsideLeftLabel || !hasFloatingLabel || isFloating || (hasFloatingLabel && hasPlaceholder);
	return { isFloatingOutsideLabel, isFloatingLeftLabel, isOutsideTopLabel, isOutsideLeftLabel, isOutsideFloated, isLeftFloated, showNativePlaceholder };
}

/** Floating / outside label geometry and label content (shimmer while loading, required star) for Input. */
export default function useInputLabelLayout(args: UseInputLabelLayoutArgs): UseInputLabelLayoutResult {
	// Arguments
	const {
		label,
		labelPlacement,
		size,
		startContent,
		isFocused,
		value,
		placeholder,
		stateProp,
		isRequired,
		prefersReducedMotion,
		leftLabelWidth,
		textInsetCh,
		effectiveState,
	} = args;

	// Constants
	const { isFloatingOutsideLabel, isFloatingLeftLabel, isOutsideTopLabel, isOutsideLeftLabel, isOutsideFloated, isLeftFloated, showNativePlaceholder } =
		getLabelFlags(labelPlacement, isFocused, value, placeholder, stateProp);
	const hasStartContent = Boolean(startContent);
	const inputSize = resolveInputSize(size);
	const outsideLayout = OUTSIDE_LABEL_LAYOUT[inputSize];
	const leftLayout = LEFT_LABEL_LAYOUT[inputSize];
	const leftLabelInset = hasStartContent ? leftLayout.inset + INLINE_START_ADDON_RESERVE_PX : leftLayout.inset;

	// Memoized Constants
	const labelContent = useMemo((): ReactNode => {
		if (!label) return null;
		const shouldShimmer = effectiveState === "loading" && typeof label === "string" && !prefersReducedMotion;
		return (
			<>
				{shouldShimmer ? <TextShimmer as="span">{label}</TextShimmer> : label}
				{isRequired && (
					<span aria-hidden className="ms-0.5 text-destructive">
						*
					</span>
				)}
			</>
		);
	}, [label, isRequired, effectiveState, prefersReducedMotion]);

	const outsideLabelAnimate = useMemo(
		(): TargetAndTransition =>
			isOutsideFloated
				? getOutsideLabelFloatAnimate(inputSize, isFloatingOutsideLabel ? getOutsideLabelX(hasStartContent) : 0)
				: getOutsideLabelRestAnimate(inputSize),
		[isOutsideFloated, isFloatingOutsideLabel, hasStartContent, inputSize],
	);

	const leftInputPadding = useMemo((): number => {
		if (!isFloatingLeftLabel) return 0;
		const measuredLeftPadding = leftLabelWidth > 0 ? leftLabelInset + leftLabelWidth + leftLayout.textGap : 0;
		const estimatedLeftPadding = leftLabelInset + estimateLabelWidthPx(label, isRequired) + leftLayout.textGap;
		return Math.max(measuredLeftPadding, estimatedLeftPadding, leftLayout.fallbackRest);
	}, [isFloatingLeftLabel, label, isRequired, leftLabelWidth, leftLabelInset, leftLayout]);

	const leftInputStyle = useMemo(
		(): CSSProperties | undefined => (isFloatingLeftLabel ? { paddingInlineStart: `calc(${leftInputPadding}px + ${textInsetCh}ch)` } : undefined),
		[isFloatingLeftLabel, leftInputPadding, textInsetCh],
	);

	return {
		isFloatingOutsideLabel,
		isFloatingLeftLabel,
		isOutsideTopLabel,
		isOutsideLeftLabel,
		isOutsideFloated,
		isLeftFloated,
		showNativePlaceholder,
		hasStartContent,
		inputSize,
		outsideLayout,
		leftLabelInset,
		leftLayoutGap: leftLayout.gap,
		labelContent,
		outsideLabelAnimate,
		leftInputStyle,
	};
}
