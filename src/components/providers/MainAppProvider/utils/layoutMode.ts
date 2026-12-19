import { readUiPrefs, syncSettingsPatch, writeUiPrefs } from "@/utils/uiPrefs.ts";

import type { Mode } from "@/types/common.ts";

export function readMode(): Mode {
	if (typeof document !== "undefined") {
		const live = document.documentElement.dataset.mode;
		if (live === "manga" || live === "anime") return live;
	}
	return readUiPrefs().mode === "manga" ? "manga" : "anime";
}

export function writeMode(mode: Mode): void {
	if (typeof document !== "undefined") document.documentElement.dataset.mode = mode;
	writeUiPrefs({ mode });
	syncSettingsPatch({ mode });
}
