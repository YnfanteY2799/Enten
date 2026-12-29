import { MENU_POPUP, MenuItem } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { FilesIcon, FolderOpenIcon, PlusIcon } from "@phosphor-icons/react";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { addToLibrary } from "@/stores/addStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { open } from "@tauri-apps/plugin-dialog";
import { Menu } from "@base-ui/react/menu";

import type { ReactNode } from "react";

/**
 * *Add files…*: the same as a drop on the window, with the picker of the computer. That one shows files or folders, never both.
 *
 * @example
 * ```tsx
 * <AddFilesMenu className="h-10 rounded-full border px-4" />
 * ```
 */
export default function AddFilesMenu({ className }: { className: string }): ReactNode {
	// Hooks
	const t = useT();

	// Functions
	async function pick(directory: boolean): Promise<void> {
		if (!isTauriRuntime()) return;
		try {
			const picked = await open({ directory, multiple: true, title: t(directory ? "library.add.folder" : "library.add.pick") });
			if (picked && picked.length > 0) addToLibrary(picked);
		} catch (cause) {
			showToast({ key: "library-add", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger data-add-files className={className}>
				<PlusIcon aria-hidden weight="bold" className="size-3.5" />
				{t("library.add.menu")}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>
						<MenuItem icon={FilesIcon} onClick={(): void => void pick(false)}>
							{t("library.add.pick")}
						</MenuItem>
						<MenuItem icon={FolderOpenIcon} onClick={(): void => void pick(true)}>
							{t("library.add.folder")}
						</MenuItem>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
