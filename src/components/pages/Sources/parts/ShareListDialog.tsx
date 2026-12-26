import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { dropMessage, formatSizeBytes } from "@/utils/functions/helpers.ts";
import useShareExport, { type ShareExport } from "../utils/useShareExport.ts";
import useShareImport, { type ShareImport } from "../utils/useShareImport.ts";
import FormError from "@/components/ui/FormError.tsx";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ShareExportPanel from "./ShareExportPanel.tsx";
import ShareImportPanel from "./ShareImportPanel.tsx";
import RepoPreviewDialog from "./RepoPreviewDialog.tsx";
import { useState, type ReactNode } from "react";

type ShareTab = "export" | "import";

type ShareListDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** An import ran, or a repository was added. */
	onApplied: () => void;
	initialTab?: ShareTab;
};

const FOOTER_BUTTON = "h-10 rounded-full px-5";

/**
 * F88 Share your list: hand over the sources and repositories you tick as one small file, or take someone else's.
 *
 * Why the list and not the file: nobody can check JSON for what it says about them. The text stays one fold away in Export.
 *
 * Trap: the parent gives it a new `key` each time it opens, so every opening starts afresh.
 *
 * @example
 * ```tsx
 * <ShareListDialog key={epoch} open={open} initialTab="import" onOpenChange={setOpen} onApplied={refresh} />
 * ```
 */
export default function ShareListDialog({ open, onOpenChange, onApplied, initialTab = "export" }: ShareListDialogProps): ReactNode {
	// State
	const [tab, setTab] = useState<ShareTab>(initialTab);

	// Hooks
	const t = useT();
	const list = useShareExport(open);
	const incoming = useShareImport({ mine: list.mine, onChanged: onApplied, onQueued: () => onOpenChange(false) });

	// Dependant Hooks — a list dropped on either side is read; without this the page would open its install sheet over the dialog.
	const dragging = useFileDrop({
		extensions: ["json"],
		enabled: open,
		busy: incoming.look !== null,
		onFile: (file): void => {
			setTab("import");
			void incoming.readFile(file);
		},
		onText: (text): void => {
			setTab("import");
			void incoming.readText(text);
		},
		onError: (cause): void => {
			setTab("import");
			incoming.fail(dropMessage(cause, t("sources.share.dropKind"), t("sources.file.readError")));
		},
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				animation="lift"
				backdrop="blur"
				showCloseButton
				onOpenChange={onOpenChange}
				className="flex max-h-[min(90dvh,720px)] flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] font-bold tracking-tight">{t("sources.share.title")}</Title>
					<Description className="text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
						{t(tab === "export" ? "sources.share.exportBody" : "sources.share.importBody")}
					</Description>
				</Header>

				<div className="mt-3 mb-4 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<Segmented<ShareTab>
						size="sm"
						value={tab}
						onValueChange={setTab}
						aria-label={t("sources.share.title")}
						className="shrink-0"
						options={[
							{ value: "export", label: t("sources.share.export") },
							{ value: "import", label: t("sources.share.import") },
						]}
					/>
					{tab === "export" && <ExportSize list={list} />}
				</div>

				<div className="-mx-3 min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] overflow-y-auto overscroll-contain">
					{tab === "export" ? (
						<ShareExportPanel list={list} />
					) : (
						<div className={incoming.read ? undefined : "px-3"}>
							<ShareImportPanel incoming={incoming} dragging={dragging} />
						</div>
					)}
				</div>

				<FormError className="mt-3 text-[13px]">{tab === "export" ? list.error : incoming.error}</FormError>

				<Footer className="items-center gap-2 pt-5">
					{tab === "export" ? (
						<ExportActions list={list} onClose={(): void => onOpenChange(false)} />
					) : (
						<ImportActions incoming={incoming} onClose={(): void => onOpenChange(false)} />
					)}
				</Footer>

				<RepoPreviewDialog
					preview={incoming.look}
					busy={incoming.repoBusy === "add"}
					onOpenChange={(next): void => {
						if (!next) incoming.closeLook();
					}}
					onConfirm={(): void => void incoming.addRepo()}
					// Only a repository already added can have a changed key, and those are not offered here.
					onTrust={incoming.closeLook}
				/>
			</Content>
		</Dialog>
	);
}

/** What the list holds as ticked, and how big the file is. */
function ExportSize({ list }: { list: ShareExport }): ReactNode {
	// Hooks
	const t = useT();

	if (list.mine === null) return null;

	// Constants
	const { sourceCount, repoCount, text } = list;

	return (
		<p role="status" data-export-summary className="text-[13px] text-muted-foreground tabular-nums">
			{sourceCount + repoCount === 0
				? t("sources.share.noneTicked")
				: t("sources.share.size", { sources: sourceCount, repos: repoCount, size: formatSizeBytes(new Blob([text]).size) })}
		</p>
	);
}

function ExportActions({ list, onClose }: { list: ShareExport; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { copied } = list;
	const empty = list.sourceCount + list.repoCount === 0;

	return (
		<>
			<Button type="button" variant="ghost" className={`${FOOTER_BUTTON} max-sm:w-full sm:ms-auto`} onClick={onClose}>
				{t("sources.share.close")}
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={empty || list.saving}
				className={`${FOOTER_BUTTON} bg-transparent max-sm:w-full`}
				onClick={(): void => void list.save()}
			>
				<DownloadSimpleIcon aria-hidden className="size-4" />
				{t("sources.share.save")}
			</Button>
			<Button type="button" disabled={empty} className={`${FOOTER_BUTTON} min-w-28 max-sm:w-full`} onClick={(): void => void list.copy()}>
				{copied ? <CheckIcon aria-hidden weight="bold" className="size-4" /> : <CopyIcon aria-hidden className="size-4" />}
				{t(copied ? "sources.share.copiedShort" : "sources.share.copy")}
			</Button>
			<span role="status" className="sr-only">
				{copied && t("sources.share.copied")}
			</span>
		</>
	);
}

function ImportActions({ incoming, onClose }: { incoming: ShareImport; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { read, reading, picked, how, text } = incoming;

	return (
		<>
			<Button type="button" variant="ghost" className={`${FOOTER_BUTTON} max-sm:w-full sm:ms-auto`} onClick={onClose}>
				{t("sources.file.cancel")}
			</Button>
			{read ? (
				<Button
					type="button"
					data-import-go
					disabled={picked.size === 0 || incoming.repoBusy !== null}
					className={`${FOOTER_BUTTON} min-w-32 max-sm:w-full`}
					onClick={incoming.apply}
				>
					{t(how === "replace" ? "sources.share.replaceGo" : "sources.share.addGo", { count: picked.size })}
				</Button>
			) : (
				<Button
					type="button"
					data-import-read
					disabled={reading || !text.trim()}
					className={`${FOOTER_BUTTON} min-w-32 max-sm:w-full`}
					onClick={(): void => void incoming.readText()}
				>
					{t(reading ? "sources.share.reading" : "sources.share.read")}
				</Button>
			)}
		</>
	);
}
