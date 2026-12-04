import type { CommonFormStates } from "@/types/index.ts";

/** How long the success check icon stays in the input end slot before fading out. */
export const FORM_SUCCESS_CHECK_VISIBLE_MS = 3_000;

export type FormControlState = CommonFormStates;

export function isFormControlBusy(state: FormControlState): boolean {
	return state === "loading";
}

export function getFieldLabelStateClass(state: FormControlState): string {
	switch (state) {
		case "error":
			return "text-destructive";
		case "success":
			return "text-green-600 dark:text-green-500";
		default:
			return "";
	}
}

/** Text caret color — mirrors label/border success & error tokens; idle/loading keep the browser default. */
export function getFieldCaretClass(state: FormControlState): string {
	switch (state) {
		case "error":
			return "caret-destructive";
		case "success":
			return "caret-green-600 dark:caret-green-500";
		default:
			return "";
	}
}

export const FIELD_STATE_WRAPPER_CLASS: Record<FormControlState, string> = {
	idle: "",
	loading: "",
	success:
		"border-green-600 ring-green-600/25 focus-within:border-green-600 focus-within:ring-green-600/25 dark:border-green-500 dark:ring-green-500/25 dark:focus-within:border-green-500 dark:focus-within:ring-green-500/25",
	error:
		"border-destructive ring-destructive/20 focus-within:border-destructive focus-within:ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
};
