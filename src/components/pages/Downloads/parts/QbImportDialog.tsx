import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import useQbImport, { type QbImportFlow, type QbRow } from "../utils/useQbImport.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { QbImportEvent, QbImportResult, QbState } from "@/api/Qbittorrent/index.ts";
import type { ReactNode } from "react";

type QbImportDialogProps = {
	open: boolean;
	knownHashes: ReadonlyArray<string>;
	onOpenChange: (open: boolean) => void;
	onImported: () => void;
};

function skipLabel(reason: string, t: (id: string) => string): string {
	switch (reason) {
		case "duplicate":
			return t("downloads.qb.reason.duplicate");
		case "missing":
			return t("downloads.qb.reason.missing");
		case "invalid":
			return t("downloads.qb.reason.invalid");
		case "not_in_backup":
			return t("downloads.qb.reason.notInBackup");
		case "disk_reserve":
			return t("downloads.qb.reason.diskReserve");
		default:
			return reason;
	}
}

function stateKey(state: QbState): string {
	switch (state) {
		case "seeding":
			return "downloads.qb.state.seeding";
		case "done":
			return "downloads.qb.state.done";
		case "partial":
			return "downloads.qb.state.partial";
		case "missing":
			return "downloads.qb.state.missing";
	}
}

function QbChecklistRow({ row, disabled, onToggle }: { row: QbRow; disabled: boolean; onToggle: (hash: string, on: boolean) => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { item } = row;

	return (
		<li className="flex items-start gap-3 border-b border-border/50 py-2.5">
			<Checkbox
				checked={row.checked && !disabled}
				disabled={disabled}
				aria-label={item.name}
				onCheckedChange={(next): void => onToggle(item.infohash, next === true)}
			/>
			<div className="min-w-0">
				<p className="truncate text-[13.5px] font-medium">{item.name}</p>
				<p className="mt-0.5 text-[12px] text-muted-foreground">
					{t(stateKey(item.state))} · {formatSizeBytes(item.sizeBytes)} · {Math.round(item.progress * 100)}%{item.savePath ? ` · ${item.savePath}` : ""}
				</p>
			</div>
		</li>
	);
}

function QbProgress({ progress }: { progress: QbImportEvent }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { done, total, current } = progress;
	const percent = total > 0 ? Math.round((done / total) * 100) : 0;

	return (
		<div>
			<div className="h-1.5 overflow-hidden rounded-full bg-muted">
				<div className="h-full bg-primary" style={{ width: `${percent}%` }} />
			</div>
			<p className="mt-2 text-[12.5px] text-muted-foreground">
				{current ? t("downloads.qb.progressCurrent", { done, total, current }) : t("downloads.qb.progress", { done, total })}
			</p>
		</div>
	);
}

/** Pick list of the torrents found in the backup. Missing files and torrents already in Enten cannot be selected. */
function QbChecklist({ flow }: { flow: QbImportFlow }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const importing = flow.phase === "importing";

	return (
		<>
			<div className="flex items-center justify-between gap-3">
				<Button type="button" variant="ghost" className="rounded-full px-3" disabled={importing} onClick={flow.selectReady}>
					{t("downloads.qb.selectReady")}
				</Button>
				<p className="text-[12.5px] text-muted-foreground">{t("downloads.qb.selected", { n: flow.chosenCount })}</p>
			</div>
			<ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
				{flow.rows.map((row) => (
					<QbChecklistRow key={row.item.infohash} row={row} disabled={importing || !row.importable} onToggle={flow.toggle} />
				))}
			</ul>
			<SwitchRow
				title={t("downloads.qb.keepSeeding")}
				hint={t("downloads.qb.keepSeedingHint")}
				checked={flow.keepSeeding}
				disabled={importing}
				onChange={flow.setKeepSeeding}
			/>
			<SwitchRow
				title={t("downloads.qb.match")}
				hint={t("downloads.qb.matchHint")}
				checked={flow.matchLibrary}
				disabled={importing}
				onChange={flow.setMatchLibrary}
			/>
			{importing && flow.progress && <QbProgress progress={flow.progress} />}
		</>
	);
}

function QbResult({ result, matching }: { result: QbImportResult; matching: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-2 text-[13.5px]">
			<p>{t("downloads.qb.done", { n: result.imported })}</p>
			{matching && <p className="text-pretty text-muted-foreground">{t("downloads.qb.matching")}</p>}
			{result.skipped.length > 0 && (
				<ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-[12.5px] text-muted-foreground">
					{result.skipped.map((row) => (
						<li key={`${row.infohash}-${row.reason}`}>
							{row.infohash.slice(0, 8)} · {skipLabel(row.reason, t)}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

/**
 * qBittorrent import. `#/Downloads?qb=1` opens it. Detect, then a checklist, then import.
 *
 * @example
 * ```tsx
 * <QbImportDialog open={qbOpen} knownHashes={hashes} onOpenChange={setQbOpen} onImported={refreshList} />
 * ```
 */
export default function QbImportDialog({ open, knownHashes, onOpenChange, onImported }: QbImportDialogProps): ReactNode {
	// Hooks
	const t = useT();
	const flow = useQbImport({ open, knownHashes, onImported });

	// Constants
	const { phase, error, result, chosenCount } = flow;
	const busy = phase === "importing" || phase === "loading";

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				open={open}
				onOpenChange={onOpenChange}
				position="center"
				size="lg"
				showCloseButton
				dismissible={!busy}
				backdrop="blur"
				className="flex max-h-[min(720px,85dvh)] flex-col gap-4"
			>
				<Header className="gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("downloads.qb.title")}</Title>
					<Description className="mt-3 w-full text-[15px] leading-relaxed text-muted-foreground">{t("downloads.qb.body")}</Description>
				</Header>
				{phase === "loading" && <p className="text-[13.5px] text-muted-foreground">{t("downloads.qb.loading")}</p>}
				{phase === "absent" && <p className="text-[13.5px] text-muted-foreground">{error ?? t("downloads.qb.missing")}</p>}
				{(phase === "list" || phase === "importing") && <QbChecklist flow={flow} />}
				{phase === "result" && result && <QbResult result={result} matching={flow.matchLibrary && result.imported > 0} />}
				{phase !== "absent" && <FormError>{error}</FormError>}
				<Footer className="items-center justify-between gap-3">
					<Close
						render={
							<Button type="button" variant="ghost" className="rounded-full px-3" disabled={phase === "importing"}>
								{phase === "result" ? t("downloads.qb.close") : t("downloads.qb.cancel")}
							</Button>
						}
					/>
					{phase !== "result" && (
						<Button
							type="button"
							size="lg"
							disabled={busy || chosenCount === 0}
							className="h-11 rounded-full px-6"
							onClick={(): void => {
								void flow.runImport();
							}}
						>
							{phase === "importing" ? t("downloads.qb.importing") : t("downloads.qb.import", { n: chosenCount })}
						</Button>
					)}
				</Footer>
			</Content>
		</Dialog>
	);
}
