import type { Mode } from "@/types/common.ts";

const key = (mode: Mode): string => `enten.home.sourcePrompt.${mode}`;

/** Whether *Show the latest from … on Home?* was answered in this mode. It is asked once: the gallery has the section after that. */
export function sourcePromptDone(mode: Mode): boolean {
	try {
		return localStorage.getItem(key(mode)) === "done";
	} catch {
		return false;
	}
}

export function finishSourcePrompt(mode: Mode): void {
	try {
		localStorage.setItem(key(mode), "done");
	} catch {
		/* ignore quota / private mode */
	}
}
