import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { appRestart, BACKUPS, backupImport } from "@/api/Backup/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";

import type { BackupCounts } from "@/api/Backup/index.ts";
import type { ReactNode } from "react";

const KINDS: ReadonlyArray<keyof BackupCounts> = ["series", "history", "sources", "rules"];
const PILL = "h-9 rounded-full px-5 text-[13px]";

function Steps({ path, onClose }: { path: string; onClose: () => void }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const client = useQueryClient();
	const { data: look, error: unread } = useQuery({
		queryKey: ["backup-look", path] as const,
		queryFn: () => backupImport(path, false),
		retry: false,
		gcTime: 0,
	});
	const restoring = useMutation({
		mutationFn: () => backupImport(path, true),
		onSuccess: () => client.invalidateQueries({ queryKey: BACKUPS }),
	});
	// No query to refresh: the page is gone, and its cache with it.
	const restart = useMutation({ mutationFn: appRestart });

	// Constants
	const summary = look?.summary;
	const error = unread ?? restoring.error ?? restart.error;

	// Functions
	function wrong(cause: unknown): string {
		const code = ipcCode(cause);
		if (code === "backup_schema") return t("settings.backup.newer");
		if (code === "backup_invalid") return t("settings.backup.unreadable");
		return ipcMessage(cause, t("undo.failed"));
	}

	return (
		<>
			<FormError>{error ? wrong(error) : null}</FormError>
			<div role="status" className="mt-4 flex flex-col gap-4 pb-5 text-[14px] leading-relaxed">
				{!summary && !error && <p className="text-muted-foreground">{t("settings.list.looking")}</p>}
				{summary && !restoring.data && (
					<>
						<p>
							{t("settings.backup.from", {
								device: summary.device,
								when: intl.formatDate(summary.createdAt, { dateStyle: "long", timeStyle: "short" }),
							})}
						</p>
						<dl className="m-0 grid grid-cols-4 gap-2 max-sm:grid-cols-2">
							{KINDS.map((kind) => (
								<div key={kind} className="flex flex-col-reverse rounded-[14px] bg-foreground/4 px-4 py-3">
									<dt className="text-[12.5px] text-muted-foreground">{t(`settings.backup.count.${kind}`)}</dt>
									<dd className="m-0 font-heading text-[22px] leading-tight font-bold tabular-nums">{intl.formatNumber(summary.counts[kind])}</dd>
								</div>
							))}
						</dl>
						<p className="text-[13.5px] text-pretty text-muted-foreground">{t("settings.backup.what")}</p>
					</>
				)}
				{restoring.data && <p>{t("settings.backup.ready")}</p>}
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				{restoring.data ? (
					<>
						<Button type="button" variant="ghost" onClick={onClose} className={PILL}>
							{t("settings.backup.later")}
						</Button>
						<Button type="button" data-backup-restart disabled={restart.isPending} onClick={(): void => restart.mutate()} className={PILL}>
							{t("settings.backup.restart")}
						</Button>
					</>
				) : (
					<>
						<Close
							render={
								<Button type="button" variant="ghost" disabled={restoring.isPending} className={PILL}>
									{t("series.cancel")}
								</Button>
							}
						/>
						<Button type="button" data-backup-restore disabled={!summary || restoring.isPending} onClick={(): void => restoring.mutate()} className={PILL}>
							{t(restoring.isPending ? "setup.welcome.restoreBusy" : "settings.backup.do")}
						</Button>
					</>
				)}
			</Footer>
		</>
	);
}

/**
 * What is in a backup, and going back to it. Nothing changes until Enten opens again.
 *
 * @example
 * ```tsx
 * <RestoreDialog path={picked} onClose={clear} />
 * ```
 */
export default function RestoreDialog({ path, onClose }: { path: string | null; onClose: () => void }): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={path !== null} onOpenChange={onOpenChange}>
			<Content open={path !== null} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("settings.backup.restoreTitle")}</Title>
					<Description className="mt-1 truncate text-[13px] text-muted-foreground">{path?.split(/[\\/]/).pop()}</Description>
				</Header>
				{path !== null && <Steps key={path} path={path} onClose={onClose} />}
			</Content>
		</Dialog>
	);
}
