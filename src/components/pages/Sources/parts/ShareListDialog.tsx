import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { VIEW_FADE, useShareReveal } from "../utils/shareMotion.ts";
import { dropMessage, formatSizeBytes } from "@/utils/functions/helpers.ts";
import useShareExport, { type ShareExport } from "../utils/useShareExport.ts";
import useShareImport, { type ShareImport } from "../utils/useShareImport.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import FoldBox from "@/components/pages/Search/parts/FoldBox.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ShareExportPanel from "./ShareExportPanel.tsx";
import ShareImportPanel from "./ShareImportPanel.tsx";
import ShareStage from "./ShareStage.tsx";
import RepoPreviewDialog from "./RepoPreviewDialog.tsx";
import { useState, type ReactNode, type ComponentProps } from "react";

type ShareTab = "export" | "import";

type ShareListDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** An import ran, or a repository was added. */
	onApplied: () => void;
	initialTab?: ShareTab;
};

const ERROR_LINE = { duration: 0.22, ease: MOTION_EASE_SMOOTH } as const;
const FOOTER_BUTTON = "h-10 rounded-full px-5";

/** What the middle of the dialog shows. */
function viewOf(tab: ShareTab, loading: boolean, read: boolean): ComponentProps<typeof ShareStage>["view"] {
	if (tab === "export") return loading ? "reading" : "export";
	return read ? "choice" : "text";
}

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
	/** The opening is over: a tab the user comes back to is simply there. */
	const [switched, setSwitched] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	const list = useShareExport(open);
	const { shown, landed } = useShareReveal(open, tab === "export" && list.loading);
	const incoming = useShareImport({ mine: list.mine, onChanged: onApplied, onQueued: () => onOpenChange(false) });

	// Dependant Hooks — a list dropped on either side is read; without this the page would open its install sheet over the dialog.
	const dragging = useFileDrop({
		extensions: ["json"],
		enabled: open,
		busy: incoming.look !== null,
		onFile: (file): void => {
			changeTab("import");
			void incoming.readFile(file);
		},
		onText: (text): void => {
			changeTab("import");
			void incoming.readText(text);
		},
		onError: (cause): void => {
			changeTab("import");
			incoming.fail(dropMessage(cause, t("sources.share.dropKind"), t("sources.file.readError")));
		},
	});

	// Constants
	const view = viewOf(tab, list.loading, incoming.read !== null);

	// Functions
	function changeTab(next: ShareTab): void {
		setSwitched(true);
		setTab(next);
	}

	return (
		<Dialog open={shown} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={shown}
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
						<m.span key={tab} className="block" variants={VIEW_FADE} initial={switched ? "hidden" : false} animate="shown">
							{t(tab === "export" ? "sources.share.exportBody" : "sources.share.importBody")}
						</m.span>
					</Description>
				</Header>

				<div className="mt-3 mb-4 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<Segmented<ShareTab>
						size="sm"
						value={tab}
						onValueChange={changeTab}
						aria-label={t("sources.share.title")}
						className="shrink-0"
						options={[
							{ value: "export", label: t("sources.share.export") },
							{ value: "import", label: t("sources.share.import") },
						]}
					/>
					{tab === "export" && <ExportSize list={list} />}
				</div>

				<ShareStage view={view}>
					{tab === "export" ? (
						<ShareExportPanel list={list} landed={landed} cascade={!switched && !reduced} />
					) : (
						<div className={incoming.read ? undefined : "px-3"}>
							<ShareImportPanel incoming={incoming} dragging={dragging} />
						</div>
					)}
				</ShareStage>

				<ErrorLine>{tab === "export" ? list.error : incoming.error}</ErrorLine>

				<Footer className="pt-5">
					<m.div
						key={tab}
						animate="shown"
						variants={VIEW_FADE}
						initial={switched ? "hidden" : false}
						className="flex w-full flex-col-reverse items-center gap-2 sm:flex-row"
					>
						{tab === "export" ? (
							<ExportActions list={list} onClose={(): void => onOpenChange(false)} />
						) : (
							<ImportActions incoming={incoming} onClose={(): void => onOpenChange(false)} />
						)}
					</m.div>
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

/** The error of the tab that is open. It makes its own room instead of pushing the buttons down. */
function ErrorLine({ children }: { children: string | null }): ReactNode {
	return (
		<AnimatePresence initial={false}>
			{children && (
				<FoldBox leave={ERROR_LINE} transition={ERROR_LINE} className="shrink-0 overflow-clip">
					<FormError className="pt-3 text-[13px]">{children}</FormError>
				</FoldBox>
			)}
		</AnimatePresence>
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
		<m.p role="status" data-export-summary variants={VIEW_FADE} initial="hidden" animate="shown" className="text-[13px] text-muted-foreground tabular-nums">
			{sourceCount + repoCount === 0
				? t("sources.share.noneTicked")
				: t("sources.share.size", { sources: sourceCount, repos: repoCount, size: formatSizeBytes(new Blob([text]).size) })}
		</m.p>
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
