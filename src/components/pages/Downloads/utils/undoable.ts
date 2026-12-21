import { removeLater } from "@/utils/functions/removeLater.ts";
import { currentSlice, saveSlice } from "@/stores/settingsStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { offerUndo } from "@/stores/undoStore.ts";

import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

type Translate = IntlState["t"];

type RemoveDownload = {
	/** `torrent-5` or `direct-2`. */
	key: string;
	name: string;
	remove: () => Promise<unknown>;
	forget: () => void;
	t: Translate;
};

/**
 * Removes a torrent or a direct download the undo way (F170). See {@link removeLater}.
 *
 * @example
 * ```ts
 * removeDownload({ key: `torrent-${id}`, name, remove: () => torrentRemove(id, false), forget, t });
 * ```
 */
export function removeDownload({ key, name, remove, forget, t }: RemoveDownload): void {
	removeLater({
		key,
		remove,
		forget,
		text: t("undo.removed", { name }),
		failed: (cause) => t("undo.removeFailed", { name, error: ipcMessage(cause, t("downloads.error.action")) }),
	});
}

/**
 * A move by hand switched this mode's queue order to Mine on the backend (F82). Shows it here too, with an Undo
 * that puts the sorted order back.
 *
 * @example
 * ```ts
 * await torrentReorder(ids);
 * keepHandOrder(mode, t);
 * ```
 */
export function keepHandOrder(mode: Mode, t: Translate): void {
	const previous = currentSlice("downloads").queueOrder;
	if (previous[mode] === "manual") return;
	saveSlice("downloads", { queueOrder: { ...previous, [mode]: "manual" } });
	const text = t("undo.setting", { name: t("settings.downloads.queueOrder"), value: t("settings.downloads.queueOrder.manual") });
	offerUndo("downloads.queueOrder", text, () => saveSlice("downloads", { queueOrder: previous }));
}
