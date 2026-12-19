import { qbDetect, qbImport, qbScan, type QbImportEvent, type QbImportResult, type QbItem, type QbState } from "@/api/Qbittorrent/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import SettingRow from "@/components/pages/Settings/parts/SettingRow.tsx";
import { formatSizeBytes, ipcMessage } from "@/components/pages/Downloads/utils/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";

type Phase = "loading" | "absent" | "list" | "importing" | "result";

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

function importable(item: QbItem, known: ReadonlySet<string>): boolean {
	return item.state !== "missing" && !known.has(item.infohash.toLowerCase());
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

/**
 * qBittorrent import. `#/Downloads?qb=1` opens it. Detect, then a checklist, then import.
 *
 * Trap: `matchLibrary` is always false. Series matching is not built yet.
 * Missing files and torrents already in Enten cannot be selected.
 *
 * @example
 * ```tsx
 * <QbImportDialog open={qbOpen} knownHashes={hashes} onOpenChange={setQbOpen} onImported={refreshList} />
 * ```
 */
export default function QbImportDialog({ open, knownHashes, onOpenChange, onImported }: QbImportDialogProps): ReactNode {
	// State
	const [phase, setPhase] = useState<Phase>("loading");
	const [items, setItems] = useState<Array<QbItem>>([]);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [keepSeeding, setKeepSeeding] = useState<boolean>(true);
	const [error, setError] = useState<string | null>(null);
	const [progress, setProgress] = useState<QbImportEvent | null>(null);
	const [result, setResult] = useState<QbImportResult | null>(null);

	// Hooks
	const t = useT();

	// Memoized Constants
	const known = useMemo(() => {
		const set = new Set<string>();
		for (const hash of knownHashes) set.add(hash.toLowerCase());
		return set;
	}, [knownHashes]);

	const chosen = useMemo(() => items.filter((item) => selected.has(item.infohash) && importable(item, known)), [items, selected, known]);

	const reportLoadError = useEffectEvent((cause: unknown): void => {
		setError(ipcMessage(cause, t("downloads.qb.error")));
		setPhase("absent");
	});

	const markEmpty = useEffectEvent((): void => {
		setError(t("downloads.qb.empty"));
		setPhase("absent");
	});

	const latestKnownHashes = useEffectEvent((): ReadonlyArray<string> => knownHashes);

	// Functions
	function toggle(hash: string, on: boolean): void {
		setSelected((prev) => {
			const next = new Set(prev);
			if (on) next.add(hash);
			else next.delete(hash);
			return next;
		});
	}

	function selectReady(): void {
		const next = new Set<string>();
		for (const item of items) {
			if (importable(item, known)) next.add(item.infohash);
		}
		setSelected(next);
	}

	async function runImport(): Promise<void> {
		if (!isTauriRuntime() || chosen.length === 0) return;
		setPhase("importing");
		setError(null);
		setProgress({ done: 0, total: chosen.length });
		try {
			const imported = await qbImport({
				infohashes: chosen.map((item) => item.infohash),
				keepSeeding,
				matchLibrary: false,
			});
			setResult(imported);
			setPhase("result");
			onImported();
		} catch (cause) {
			setError(ipcMessage(cause, t("downloads.qb.error")));
			setPhase("list");
		}
	}

	// Effects
	useEffect(() => {
		if (!open) return;
		let cancelled = false;
		setPhase("loading");
		setError(null);
		setResult(null);
		setProgress(null);
		setItems([]);
		setSelected(new Set());
		if (!isTauriRuntime()) {
			setPhase("absent");
			return;
		}
		void (async (): Promise<void> => {
			try {
				const detected = await qbDetect();
				if (cancelled) return;
				if (!detected.found || !detected.path) {
					setPhase("absent");
					return;
				}
				const next = await qbScan(detected.path);
				if (cancelled) return;
				if (next.length === 0) {
					markEmpty();
					return;
				}
				const have = new Set(latestKnownHashes().map((hash) => hash.toLowerCase()));
				const picked = new Set<string>();
				for (const item of next) {
					if (importable(item, have)) picked.add(item.infohash);
				}
				setItems(next);
				setSelected(picked);
				setPhase("list");
			} catch (cause) {
				if (!cancelled) reportLoadError(cause);
			}
		})();
		return (): void => {
			cancelled = true;
		};
	}, [open]);

	useEffect(() => {
		if (!open || !isTauriRuntime()) return;
		let unlisten: (() => void) | undefined;
		let cancelled = false;
		void listen<QbImportEvent>("enten:qb-import", (event) => {
			setProgress(event.payload);
		}).then((stop) => {
			if (cancelled) stop();
			else unlisten = stop;
		});
		return (): void => {
			cancelled = true;
			unlisten?.();
		};
	}, [open]);

	const busy = phase === "importing" || phase === "loading";
	const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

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
				{(phase === "list" || phase === "importing") && (
					<>
						<div className="flex items-center justify-between gap-3">
							<Button type="button" variant="ghost" className="rounded-full px-3" disabled={busy} onClick={selectReady}>
								{t("downloads.qb.selectReady")}
							</Button>
							<p className="text-[12.5px] text-muted-foreground">{t("downloads.qb.selected", { n: chosen.length })}</p>
						</div>
						<ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
							{items.map((item) => {
								const disabled = busy || !importable(item, known);
								return (
									<li key={item.infohash} className="flex items-start gap-3 border-b border-border/50 py-2.5">
										<Checkbox
											checked={selected.has(item.infohash) && !disabled}
											disabled={disabled}
											aria-label={item.name}
											onCheckedChange={(next): void => toggle(item.infohash, next === true)}
										/>
										<div className="min-w-0">
											<p className="truncate text-[13.5px] font-medium">{item.name}</p>
											<p className="mt-0.5 text-[12px] text-muted-foreground">
												{t(stateKey(item.state))} · {formatSizeBytes(item.sizeBytes)} · {Math.round(item.progress * 100)}%
												{item.savePath ? ` · ${item.savePath}` : ""}
											</p>
										</div>
									</li>
								);
							})}
						</ul>
						<SettingRow title={t("downloads.qb.keepSeeding")} hint={t("downloads.qb.keepSeedingHint")}>
							<Switch checked={keepSeeding} disabled={busy} ariaLabel={t("downloads.qb.keepSeeding")} onCheckedChange={setKeepSeeding} />
						</SettingRow>
						{phase === "importing" && progress && (
							<div>
								<div className="h-1.5 overflow-hidden rounded-full bg-muted">
									<div className="h-full bg-primary" style={{ width: `${percent}%` }} />
								</div>
								<p className="mt-2 text-[12.5px] text-muted-foreground">
									{progress.current
										? t("downloads.qb.progressCurrent", { done: progress.done, total: progress.total, current: progress.current })
										: t("downloads.qb.progress", { done: progress.done, total: progress.total })}
								</p>
							</div>
						)}
					</>
				)}
				{phase === "result" && result && (
					<div className="flex flex-col gap-2 text-[13.5px]">
						<p>{t("downloads.qb.done", { n: result.imported })}</p>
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
				)}
				{error && phase !== "absent" && (
					<p role="alert" className="text-[12.5px] text-destructive">
						{error}
					</p>
				)}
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
							disabled={busy || chosen.length === 0}
							className="h-11 rounded-full px-6"
							onClick={(): void => {
								void runImport();
							}}
						>
							{phase === "importing" ? t("downloads.qb.importing") : t("downloads.qb.import", { n: chosen.length })}
						</Button>
					)}
				</Footer>
			</Content>
		</Dialog>
	);
}
