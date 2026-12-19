import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { sourcesExport, sourcesImportApply, sourcesImportRead, type ImportRead } from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";

type ShareListDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onApplied: () => void;
	initialTab?: "export" | "import";
};

/**
 * F88 Share your list — export JSON (copy) and import with preview / add or replace.
 */
export default function ShareListDialog({ open, onOpenChange, onApplied, initialTab = "export" }: ShareListDialogProps): ReactNode {
	// State
	const [tab, setTab] = useState<"export" | "import">(initialTab);
	const [exportText, setExportText] = useState<string>("");
	const [importText, setImportText] = useState<string>("");
	const [preview, setPreview] = useState<ImportRead | null>(null);
	const [picked, setPicked] = useState<Set<string>>(new Set());
	const [busy, setBusy] = useState<boolean>(false);
	const [note, setNote] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Memoized Functions / effect events
	const loadExport = useEffectEvent(async (): Promise<void> => {
		setBusy(true);
		setError(null);
		try {
			const data = await sourcesExport();
			setExportText(JSON.stringify(data, null, 2));
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.share.error")));
		} finally {
			setBusy(false);
		}
	});

	// Effects — parent remounts this dialog (key) when opening; only fetch export here.
	useEffect(() => {
		if (!open || tab !== "export") return;
		void loadExport();
	}, [open, tab]);

	async function copyExport(): Promise<void> {
		try {
			await navigator.clipboard.writeText(exportText);
			setNote(t("sources.share.copied"));
		} catch {
			setError(t("sources.share.copyError"));
		}
	}

	async function readImport(): Promise<void> {
		const text = importText.trim();
		if (!text) return;
		setBusy(true);
		setError(null);
		setNote(null);
		try {
			const next = await sourcesImportRead(text);
			setPreview(next);
			setPicked(new Set(next.sources.filter((row) => !row.alreadyHere).map((row) => row.id)));
		} catch (cause) {
			setPreview(null);
			setError(ipcMessage(cause, t("sources.share.error")));
		} finally {
			setBusy(false);
		}
	}

	async function applyImport(replace: boolean): Promise<void> {
		if (!preview || picked.size === 0) return;
		setBusy(true);
		setError(null);
		try {
			// Rows already here cannot be ticked. Replace still takes them, or it would remove sources the file lists.
			const here = replace ? preview.sources.filter((row) => row.alreadyHere).map((row) => row.id) : [];
			const result = await sourcesImportApply(preview.data, [...picked, ...here], replace);
			const done = t("sources.share.done", { added: result.added, updated: result.updated });
			setNote(result.skipped > 0 ? `${done} ${t("sources.share.skipped", { n: result.skipped })}` : done);
			onApplied();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.share.error")));
		} finally {
			setBusy(false);
		}
	}

	function togglePick(id: string, alreadyHere: boolean): void {
		if (alreadyHere) return;
		setPicked((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content size="lg" open={open} dismissible animation="lift" backdrop="blur" showCloseButton onOpenChange={onOpenChange} className="flex max-h-[min(90dvh,640px)] flex-col">
				<Header>
					<Title className="font-heading text-[24px] font-bold tracking-tight">{t("sources.share.title")}</Title>
					<Description className="sr-only">{t("sources.share.title")}</Description>
				</Header>

				<div className="mb-3 flex gap-2">
					<Button type="button" size="sm" variant={tab === "export" ? "default" : "outline"} className="rounded-full" onClick={(): void => setTab("export")}>
						{t("sources.share.export")}
					</Button>
					<Button
						type="button"
						size="sm"
						variant={tab === "import" ? "default" : "outline"}
						className="rounded-full"
						onClick={(): void => {
							setTab("import");
							setPreview(null);
						}}
					>
						{t("sources.share.import")}
					</Button>
				</div>

				<div className="min-h-0 flex-1 overflow-y-auto">
					{tab === "export" ? (
						<div className="flex flex-col gap-3">
							<textarea
								readOnly
								value={exportText}
								aria-label={t("sources.share.export")}
								className="min-h-48 w-full resize-y rounded-xl border border-border bg-foreground/[0.03] p-3 font-mono text-[11.5px] leading-relaxed text-foreground"
							/>
							<Button type="button" variant="secondary" disabled={busy || !exportText} className="self-start rounded-full" onClick={(): void => void copyExport()}>
								{t("sources.share.copy")}
							</Button>
						</div>
					) : (
						<div className="flex flex-col gap-3">
							<textarea
								value={importText}
								onChange={(event): void => setImportText(event.target.value)}
								placeholder={t("sources.share.paste")}
								aria-label={t("sources.share.import")}
								className="min-h-32 w-full resize-y rounded-xl border border-border bg-transparent p-3 font-mono text-[11.5px] leading-relaxed"
							/>
							<Button type="button" variant="secondary" disabled={busy || !importText.trim()} className="self-start rounded-full" onClick={(): void => void readImport()}>
								{busy ? t("sources.share.reading") : t("sources.share.read")}
							</Button>
							{preview && (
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
													checked={picked.has(row.id)}
													disabled={row.alreadyHere}
													label={`${row.name} · ${row.type}`}
													onCheckedChange={(): void => togglePick(row.id, row.alreadyHere)}
												/>
											</li>
										))}
									</ul>
									<div className="mt-3 flex flex-wrap gap-2">
										<Button type="button" disabled={busy || picked.size === 0} className="rounded-full" onClick={(): void => void applyImport(false)}>
											{t("sources.share.add")}
										</Button>
										<Button type="button" variant="outline" disabled={busy || picked.size === 0} className="rounded-full" onClick={(): void => void applyImport(true)}>
											{t("sources.share.replace")}
										</Button>
									</div>
								</div>
							)}
						</div>
					)}
				</div>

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
