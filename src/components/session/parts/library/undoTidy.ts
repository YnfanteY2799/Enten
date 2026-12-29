import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { tidyUndo } from "@/api/Library/index.ts";
import { showToast } from "@/stores/undoStore.ts";

import type { IntlState } from "@/utils/i18n/types.ts";

/**
 * *Undo* of the last *Tidy names* (D-88), and what came of it. Resolves to whether every name is back.
 *
 * @example
 * ```ts
 * await undoTidy(t);
 * ```
 */
export default async function undoTidy(t: IntlState["t"]): Promise<boolean> {
	const key = "library-job";
	showToast({ key, tone: "busy", text: t("library.tidy.undoing"), seconds: null });
	try {
		const { restored, left } = await tidyUndo();
		if (left > 0) showToast({ key, tone: "error", wrap: true, text: t("library.tidy.undoneSome", { restored, left }) });
		else showToast({ key, tone: "done", text: t("library.tidy.undone", { count: restored }) });
		return left === 0;
	} catch (cause) {
		const text = ipcCode(cause) === "job_running" ? t("library.tidy.job_running") : ipcMessage(cause, t("undo.failed"));
		showToast({ key, tone: "error", wrap: true, text });
		return false;
	}
}
