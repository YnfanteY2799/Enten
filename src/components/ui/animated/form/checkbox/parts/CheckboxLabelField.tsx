import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import TextShimmer from "@/components/ui/animated/surface/text/Shimmer.tsx";
import Label from "@/components/ui/primitives/label.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

export type CheckboxLabelFieldProps = {
	checkbox: ReactNode;
	label: ReactNode;
	labelClassName?: string;
	effectiveState: FormControlState;
	prefersReducedMotion: boolean;
	noAnimation: boolean;
};

/** Label wrapper with no feedback row; the label shimmers while the field is loading. */
export function CheckboxLabelField({ checkbox, label, labelClassName, effectiveState, prefersReducedMotion, noAnimation }: CheckboxLabelFieldProps): ReactNode {
	return (
		<Label className={cn(labelClassName, getFieldLabelStateClass(effectiveState), effectiveState === "idle" && "text-foreground")}>
			{checkbox}
			{effectiveState === "loading" && typeof label === "string" && !prefersReducedMotion && !noAnimation ? (
				<TextShimmer as="span">{label}</TextShimmer>
			) : (
				label
			)}
		</Label>
	);
}
