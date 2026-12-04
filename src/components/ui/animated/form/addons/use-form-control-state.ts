import { isFormControlBusy, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state";
import { useCallback, useState } from "react";

export type UseFormControlStateOptions = {
	state?: FormControlState;
	validationInvalid: boolean;
	onStateChange?: (next: FormControlState) => void;
};

export type UseFormControlStateResult = {
	effectiveState: FormControlState;
	isBusy: boolean;
	dismissSuccessOnEdit: () => void;
};

export default function useFormControlState(args: UseFormControlStateOptions): UseFormControlStateResult {
	// Arguments
	const { state: stateProp = "idle", validationInvalid, onStateChange } = args;

	// State
	const [prevStateProp, setPrevStateProp] = useState<FormControlState>(stateProp);
	const [successDismissed, setSuccessDismissed] = useState<boolean>(false);

	// Reset dismiss when leaving success — render edge, not an effect.
	if (stateProp !== prevStateProp) {
		setPrevStateProp(stateProp);
		if (stateProp !== "success" && successDismissed) setSuccessDismissed(false);
	}

	// Constants
	const effectiveState: FormControlState = validationInvalid ? "error" : successDismissed && stateProp === "success" ? "idle" : stateProp;

	// Memoized Functions
	const dismissSuccessOnEdit = useCallback((): void => {
		if (stateProp === "success" && !successDismissed) {
			setSuccessDismissed(true);
			onStateChange?.("idle");
		}
	}, [stateProp, successDismissed, onStateChange]);

	return {
		effectiveState,
		isBusy: isFormControlBusy(effectiveState),
		dismissSuccessOnEdit,
	};
}
