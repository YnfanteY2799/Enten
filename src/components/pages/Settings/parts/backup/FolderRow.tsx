import { BACKUPS, backupNow, backupTroubleOptions } from "@/api/Backup/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";

import type { ReactNode } from "react";

const BUTTON = "h-9 rounded-full px-4 text-[13px]";

/**
 * Where the automatic backups go, and what was wrong with the last one. A new folder gets a backup first and counts only when that worked.
 *
 * @example
 * ```tsx
 * <FolderRow />
 * ```
 */
export default function FolderRow(): ReactNode {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: storage, ready, patch } = useSettingsSlice("storage");
	const { data: trouble } = useQuery({ ...backupTroubleOptions(), enabled: isTauriRuntime() });
	const { mutate, isPending, error } = useMutation({
		mutationFn: (folder: string | null) => backupNow(folder),
		onSuccess: (_, backupFolder) => {
			patch({ backupFolder });
			return client.invalidateQueries({ queryKey: BACKUPS });
		},
	});
	useTauriEvent("enten:backup-looked", () => void client.invalidateQueries({ queryKey: BACKUPS }));

	// Constants
	const { backupFolder } = storage;
	const wrong = error
		? t("settings.backup.folderFailed", { why: ipcCode(error) === "folder_offline" ? t("settings.backup.folderGone") : ipcMessage(error, t("undo.failed")) })
		: trouble && t(`settings.backup.trouble.${trouble.kind}`, { why: trouble.detail ?? "" });

	// Functions
	async function pick(): Promise<void> {
		const folder = await open({ directory: true, multiple: false, defaultPath: backupFolder ?? undefined, title: t("settings.backup.folder") }).catch(
			() => null,
		);
		if (typeof folder === "string" && folder !== "") mutate(folder);
	}

	return (
		<div className="border-b border-border/50 last:border-b-0 [&>div]:border-b-0">
			<SettingRow title={t("settings.backup.folder")} hint={backupFolder ? <span className="break-all">{backupFolder}</span> : t("settings.backup.folderOwn")}>
				<span className="flex flex-wrap justify-end gap-2">
					{backupFolder && (
						<Button type="button" variant="ghost" disabled={!ready || isPending} className={BUTTON} onClick={(): void => mutate(null)}>
							{t("settings.backup.folderUsual")}
						</Button>
					)}
					<Button type="button" data-backup-folder variant="outline" disabled={!ready || isPending} className={BUTTON} onClick={(): void => void pick()}>
						{t(isPending ? "settings.backup.folderTrying" : "settings.playback.program.change")}
					</Button>
				</span>
			</SettingRow>
			<p role="alert" className={wrong ? "pb-3.5 text-[13px] leading-snug text-pretty text-destructive" : "sr-only"}>
				{wrong}
			</p>
		</div>
	);
}
