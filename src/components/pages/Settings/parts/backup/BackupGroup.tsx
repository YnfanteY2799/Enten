import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { BACKUPS, backupExport, backupsOptions } from "@/api/Backup/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettingsSlice, type StoragePrefs } from "@/stores/settingsStore.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import { cn, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { open, save } from "@tauri-apps/plugin-dialog";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { useId, useState, type ReactNode } from "react";
import RestoreDialog from "./RestoreDialog.tsx";
import BackupLine from "./BackupLine.tsx";
import FolderRow from "./FolderRow.tsx";

const EVERY: ReadonlyArray<StoragePrefs["backupEvery"]> = ["day", "week", "month", "off"];
const PILL = cn(
	FOCUS_RING,
	"h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5 disabled:pointer-events-none disabled:opacity-45",
);
const FILES = ["enten-backup"];

/**
 * Settings → General → Backups: how often Enten makes one by itself, the ones it has, one more for another drive, and going back to one.
 *
 * @example
 * ```tsx
 * <BackupGroup />
 * ```
 */
export default function BackupGroup(): ReactNode {
	// State
	const [listed, setListed] = useState<boolean>(false);
	const [picked, setPicked] = useState<string | null>(null);

	// Hooks
	const id = useId();
	const { t, intl } = useIntl();
	const client = useQueryClient();
	const { value: storage, ready, patch } = useSettingsSlice("storage");
	const { data: backups = [] } = useQuery({ ...backupsOptions(storage.backupFolder), enabled: isTauriRuntime() });
	const saving = useMutation({
		mutationFn: async () => {
			const day = new Date().toLocaleDateString("sv");
			const path = await save({
				title: t("settings.backup.where"),
				defaultPath: `Enten-${day}.enten-backup`,
				filters: [{ name: t("settings.backup.files"), extensions: FILES }],
			});
			return path === null ? null : backupExport(path);
		},
		// It can be saved over one of the list.
		onSuccess: (saved) => (saved ? client.invalidateQueries({ queryKey: BACKUPS }) : undefined),
	});

	// Constants
	const last = backups[0];
	const devices = new Set(backups.map(({ device }) => device));

	// Functions
	async function pick(): Promise<void> {
		const path = await open({ multiple: false, title: t("settings.backup.pick"), filters: [{ name: t("settings.backup.files"), extensions: FILES }] });
		if (typeof path === "string") setPicked(path);
	}

	return (
		<>
			<SettingGroupTitle>{t("settings.backup.group")}</SettingGroupTitle>
			<SegmentedRow
				disabled={!ready}
				title={t("settings.backup.every")}
				hint={t("settings.backup.everyHint")}
				value={storage.backupEvery}
				onChange={(backupEvery): void => patch({ backupEvery })}
				options={EVERY.map((value) => ({ value, label: t(`settings.backup.every.${value}`) }))}
			/>
			{storage.backupEvery !== "off" && (
				<>
					<FolderRow />
					<StepperRow
						min={1}
						max={50}
						step={1}
						disabled={!ready}
						value={storage.backupKeep}
						title={t("settings.backup.keep")}
						hint={t("settings.backup.keepHint")}
						onChange={(backupKeep): void => patch({ backupKeep })}
					/>
				</>
			)}
			<div data-backups className="border-b border-border/50 last:border-b-0 [&>div:first-child]:border-b-0">
				<SettingRow
					title={t("settings.backup.kept")}
					hint={
						last
							? t("settings.backup.last", {
									count: backups.length,
									when: intl.formatDate(last.createdAt, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }),
								})
							: t("settings.backup.none")
					}
				>
					{last && (
						<button type="button" aria-expanded={listed} aria-controls={id} onClick={(): void => setListed(!listed)} className={PILL}>
							{t(listed ? "settings.backup.hide" : "settings.backup.see")}
						</button>
					)}
				</SettingRow>
				<Fold open={listed && last !== undefined}>
					<ul id={id} className="m-0 flex list-none flex-col gap-1 p-0 pb-3.5">
						{backups.map((backup) => (
							<BackupLine key={backup.path} backup={backup} elsewhere={devices.size > 1} onRestore={(): void => setPicked(backup.path)} />
						))}
					</ul>
				</Fold>
			</div>
			<SettingRow title={t("settings.backup.save")} hint={t("settings.backup.saveHint")}>
				<div className="flex items-center gap-3">
					<span role="status" className="text-[13px]">
						{saving.data && (
							<button
								type="button"
								onClick={(): void => void revealFiles(saving.data?.path ?? null, t("series.file.gone"))}
								className={cn(FOCUS_RING, "rounded font-medium text-primary underline-offset-4 hover:underline")}
							>
								{t("settings.backup.saved")}
							</button>
						)}
					</span>
					<button type="button" data-backup-save disabled={saving.isPending} onClick={(): void => saving.mutate()} className={PILL}>
						{t(saving.isPending ? "settings.list.saving" : "settings.list.exportOpen")}
					</button>
				</div>
			</SettingRow>
			<p role="alert" className={cn("text-[12.5px] leading-snug text-destructive", saving.error ? "py-3" : "sr-only")}>
				{saving.error && ipcMessage(saving.error, t("undo.failed"))}
			</p>
			<SettingRow title={t("settings.backup.restore")} hint={t("settings.backup.restoreHint")}>
				<button type="button" data-backup-pick onClick={(): void => void pick()} className={PILL}>
					{t("settings.list.importOpen")}
				</button>
			</SettingRow>
			<RestoreDialog path={picked} onClose={(): void => setPicked(null)} />
		</>
	);
}
