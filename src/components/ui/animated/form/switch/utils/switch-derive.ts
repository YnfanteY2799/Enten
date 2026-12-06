import { SIZES, type SwitchSize } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
import { SWITCH_MOTION, type SwitchMotion, type SwitchMotionConfig } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";

import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import type { ReactNode } from "react";

export type SwitchView = {
	id: string;
	descriptionId: string | undefined;
	errorId: string;
	successId: string;
	metrics: (typeof SIZES)[SwitchSize];
	motion: SwitchMotionConfig;
	staticMotion: boolean;
	busy: boolean;
	canInteract: boolean;
	squish: boolean;
	shake: boolean;
	showIcons: boolean;
	accessibleName: string | undefined;
	showError: boolean;
	showSuccess: boolean;
	ariaInvalid: boolean | undefined;
	ariaDescribedBy: string | undefined;
};

export function resolveSwitchChecked(checkedProp: boolean | undefined, value: boolean | undefined): boolean | undefined {
	return checkedProp ?? (typeof value === "boolean" ? value : undefined);
}

export function deriveSwitchView(args: {
	idProp: string | undefined;
	generatedId: string;
	description: ReactNode | undefined;
	size: SwitchSize;
	motionPreset: SwitchMotion;
	reduce: boolean | null;
	loading: boolean;
	isBusy: boolean;
	disabled: boolean;
	readOnly: boolean;
	isPressed: boolean;
	ariaLabel: string | undefined;
	label: ReactNode | undefined;
	effectiveState: FormControlState;
	errorMessage: ReactNode | undefined;
	successMessage: ReactNode | undefined;
	ariaDescribedByProp: string | undefined;
	ariaInvalidProp: boolean | undefined;
	uncheckedIcon: ReactNode | undefined;
	checkedIcon: ReactNode | undefined;
}): SwitchView {
	const id = args.idProp ?? args.generatedId;
	const descriptionId = args.description ? `${id}-description` : undefined;
	const errorId = `${id}-error`;
	const successId = `${id}-success`;
	const showError = args.effectiveState === "error" && Boolean(args.errorMessage);
	const showSuccess = args.effectiveState === "success" && Boolean(args.successMessage);
	const busy = args.loading || args.isBusy;
	const staticMotion = Boolean(args.reduce) || args.motionPreset === "none";
	const canInteract = !args.disabled && !busy && !args.readOnly;
	const hasIcon = args.uncheckedIcon !== undefined || args.checkedIcon !== undefined;

	return {
		id,
		descriptionId,
		errorId,
		successId,
		metrics: SIZES[args.size],
		motion: SWITCH_MOTION[args.motionPreset],
		staticMotion,
		busy,
		canInteract,
		squish: canInteract && args.isPressed && !staticMotion,
		shake: !staticMotion && args.disabled && args.isPressed,
		showIcons: hasIcon && !busy,
		accessibleName: args.ariaLabel ?? (typeof args.label === "string" ? args.label : undefined),
		showError,
		showSuccess,
		ariaInvalid: args.effectiveState === "error" ? true : args.ariaInvalidProp,
		ariaDescribedBy:
			[args.ariaDescribedByProp, descriptionId, showError ? errorId : undefined, showSuccess ? successId : undefined].filter(Boolean).join(" ") ||
			undefined,
	};
}
