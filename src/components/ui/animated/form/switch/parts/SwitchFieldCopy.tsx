import { getFieldLabelStateClass, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import TextShimmer from "@/components/ui/animated/surface/text/Shimmer.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

export type SwitchFieldCopyProps = {
	id: string;
	label?: ReactNode;
	description?: ReactNode;
	descriptionId?: string;
	effectiveState: FormControlState;
	prefersReducedMotion: boolean;
	isBusy: boolean;
	isDisabled: boolean;
	readOnly: boolean;
};

/**
 * Label + description block for the switch. The label shimmers while busy.
 */
export function SwitchFieldCopy(props: SwitchFieldCopyProps): ReactNode {
	// Props
	const { id, label, description, descriptionId, effectiveState, prefersReducedMotion, isBusy, isDisabled, readOnly } = props;

	// Constants
	const hasCopy = label !== null && label !== undefined;
	const hasDescription = description !== null && description !== undefined;
	if (!hasCopy && !hasDescription) return null;

	const labelClassName = cn("text-sm font-medium", getFieldLabelStateClass(effectiveState), effectiveState === "idle" && "text-foreground");
	const shimmerLabel = hasCopy && typeof label === "string" && isBusy && !prefersReducedMotion;

	return (
		<label htmlFor={id} className={cn("min-w-0 cursor-pointer select-none", isDisabled && "cursor-not-allowed opacity-60", readOnly && "cursor-default")}>
			<span className="flex flex-col gap-0.5">
				{shimmerLabel ? (
					<TextShimmer as="span" className={labelClassName}>
						{label}
					</TextShimmer>
				) : hasCopy ? (
					<span className={labelClassName}>{label}</span>
				) : null}
				{hasDescription ? (
					<p id={descriptionId} className="text-sm text-muted-foreground">
						{description}
					</p>
				) : null}
			</span>
		</label>
	);
}
