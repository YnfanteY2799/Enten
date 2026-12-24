import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import useShareList, { type ShareList, type ShareTab } from "../utils/useShareList.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ImportRead } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type ShareListDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onApplied: () => void;
	initialTab?: ShareTab;
};

function ExportPanel({ share }: { share: ShareList }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3">
			<textarea
				readOnly
				value={share.exportText}
				aria-label={t("sources.share.export")}
				className="min-h-48 w-full resize-y rounded-xl border border-border bg-foreground/[0.03] p-3 font-mono text-[11.5px] leading-relaxed text-foreground"
			/>
			<Button
				type="button"
				variant="secondary"
				disabled={share.busy || !share.exportText}
				className="self-start rounded-full"
				onClick={(): void => void share.copyExport()}
			>
				{t("sources.share.copy")}
			</Button>
		</div>
	);
}

/** What a pasted list would change, with a tick per source. Sources already here cannot be ticked. */
function ImportPreview({ share, preview }: { share: ShareList; preview: ImportRead }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const cannotApply = share.busy || share.picked.size === 0;

	return (
		<div className="rounded-[14px] border border-border/60 p-3">
			<p className="text-[13px] font-medium">
				{t("sources.share.summary", {
					newSources: preview.newSources,
					existing: preview.existingSources,
					newRepos: preview.newRepos,
				})}
			</p>
			{preview.skippedSecrets > 0 && (
				<p className="mt-1 text-[12px] text-muted-foreground">{t("sources.share.skippedSecrets", { n: preview.skippedSecrets })}</p>
			)}
			{preview.newRepos > 0 && <p className="mt-1 text-[12px] text-muted-foreground">{t("sources.share.reposLater")}</p>}
			<ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
				{preview.sources.map((row) => (
					<li key={row.id} className={row.alreadyHere ? "opacity-50" : undefined}>
						<Checkbox
							checked={share.picked.has(row.id)}
							disabled={row.alreadyHere}
							label={`${row.name} · ${row.type}`}
							onCheckedChange={(): void => share.togglePick(row.id)}
						/>
					</li>
				))}
			</ul>
			<div className="mt-3 flex flex-wrap gap-2">
				<Button type="button" disabled={cannotApply} className="rounded-full" onClick={(): void => void share.applyImport(false)}>
					{t("sources.share.add")}
				</Button>
				<Button type="button" variant="outline" disabled={cannotApply} className="rounded-full" onClick={(): void => void share.applyImport(true)}>
					{t("sources.share.replace")}
				</Button>
			</div>
		</div>
	);
}

function ImportPanel({ share }: { share: ShareList }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3">
			<textarea
				value={share.importText}
				onChange={(event): void => share.setImportText(event.target.value)}
				placeholder={t("sources.share.paste")}
				aria-label={t("sources.share.import")}
				className="min-h-32 w-full resize-y rounded-xl border border-border bg-transparent p-3 font-mono text-[11.5px] leading-relaxed"
			/>
			<Button
				type="button"
				variant="secondary"
				disabled={share.busy || !share.importText.trim()}
				className="self-start rounded-full"
				onClick={(): void => void share.readImport()}
			>
				{share.busy ? t("sources.share.reading") : t("sources.share.read")}
			</Button>
			{share.preview && <ImportPreview share={share} preview={share.preview} />}
		</div>
	);
}

/**
 * F88 Share your list — export JSON (copy) and import with preview / add or replace.
 */
export default function ShareListDialog({ open, onOpenChange, onApplied, initialTab = "export" }: ShareListDialogProps): ReactNode {
	// Hooks
	const t = useT();
	const share = useShareList({ open, initialTab, onApplied, onQueued: () => onOpenChange(false) });

	// Constants
	const { tab, note, error } = share;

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
				className="flex max-h-[min(90dvh,640px)] flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] font-bold tracking-tight">{t("sources.share.title")}</Title>
					<Description className="sr-only">{t("sources.share.title")}</Description>
				</Header>

				<div className="mb-3 flex gap-2">
					<Button
						type="button"
						size="sm"
						variant={tab === "export" ? "default" : "outline"}
						className="rounded-full"
						onClick={(): void => share.showTab("export")}
					>
						{t("sources.share.export")}
					</Button>
					<Button
						type="button"
						size="sm"
						variant={tab === "import" ? "default" : "outline"}
						className="rounded-full"
						onClick={(): void => share.showTab("import")}
					>
						{t("sources.share.import")}
					</Button>
				</div>

				<div className="min-h-0 flex-1 overflow-y-auto">{tab === "export" ? <ExportPanel share={share} /> : <ImportPanel share={share} />}</div>

				{(note || error) && (
					<p role={error ? "alert" : "status"} className={error ? "mt-2 text-[12.5px] text-destructive" : "mt-2 text-[12.5px] text-muted-foreground"}>
						{error ?? note}
					</p>
				)}

				<Footer className="justify-end">
					<Button type="button" variant="ghost" className="rounded-full" onClick={(): void => onOpenChange(false)}>
						{t("sources.sheet.done")}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}
