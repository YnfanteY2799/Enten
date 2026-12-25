import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { torrentDetails } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { showToast } from "@/stores/undoStore.ts";

/**
 * Opens the folder that holds a download's files, with the first one selected, or says why it cannot.
 *
 * Trap: the engine gives a path only while the files are where Enten left them, so `null` means they were moved or deleted outside Enten
 * (the menu offers the command only for finished downloads).
 *
 * @example
 * ```ts
 * await revealFiles(details.folder, t("downloads.folder.missing"));
 * ```
 */
export default async function revealFiles(path: string | null, missing: string): Promise<void> {
	if (!isTauriRuntime()) return;
	const shown =
		path !== null &&
		(await revealItemInDir(path).then(
			() => true,
			() => false,
		));
	if (!shown) showToast({ key: "open-folder", tone: "error", text: missing });
}

/** The same for a finished torrent by its id, from anywhere in the app. */
export async function revealDownload(id: number, missing: string): Promise<void> {
	if (!isTauriRuntime()) return;
	const folder = await torrentDetails(id).then(
		(details) => details.folder,
		() => null,
	);
	await revealFiles(folder, missing);
}
