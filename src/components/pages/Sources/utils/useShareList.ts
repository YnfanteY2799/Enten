import { sourcesExport, sourcesImportApply, sourcesImportRead, type ImportRead } from "@/api/Sources/index.ts";
import { showToast } from "@/stores/undoStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useState } from "react";

export type ShareTab = "export" | "import";

export type ShareList = {
	tab: ShareTab;
	busy: boolean;
	note: string | null;
	error: string | null;
	exportText: string;
	importText: string;
	/** Ids ticked for import. */
	picked: ReadonlySet<string>;
	preview: ImportRead | null;
	showTab: (tab: ShareTab) => void;
	togglePick: (id: string) => void;
	copyExport: () => Promise<void>;
	readImport: () => Promise<void>;
	setImportText: (text: string) => void;
	applyImport: (replace: boolean) => Promise<void>;
};

/**
 * Share your list (F88): load the export, read a pasted list, then add it or replace yours.
 *
 * Adding or replacing waits for its undo toast to run out, like Remove (F89): Undo means nothing changed. A second toast says what came of it.
 *
 * @example
 * ```ts
 * const share = useShareList({ open, initialTab: "export", onApplied: refreshSources, onQueued: close });
 * ```
 */
export default function useShareList({
	open,
	initialTab,
	onApplied,
	onQueued,
}: {
	open: boolean;
	initialTab: ShareTab;
	onApplied: () => void;
	/** The import is waiting on its undo toast: the dialog can close. */
	onQueued: () => void;
}): ShareList {
	// State
	const [tab, setTab] = useState<ShareTab>(initialTab);
	const [exportText, setExportText] = useState<string>("");
	const [importText, setImportText] = useState<string>("");
	const [preview, setPreview] = useState<ImportRead | null>(null);
	const [picked, setPicked] = useState<Set<string>>(new Set());
	const [busy, setBusy] = useState<boolean>(false);
	const [note, setNote] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Functions
	/** Resolves `false` when `work` failed and its error is showing. */
	async function run(work: () => Promise<void>): Promise<boolean> {
		setBusy(true);
		setError(null);
		try {
			await work();
			return true;
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.share.error")));
			return false;
		} finally {
			setBusy(false);
		}
	}

	function showTab(next: ShareTab): void {
		setTab(next);
		if (next === "import") setPreview(null);
	}

	function togglePick(id: string): void {
		setPicked((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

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
		setNote(null);
		const ok = await run(async () => {
			const next = await sourcesImportRead(text);
			setPreview(next);
			setPicked(new Set(next.sources.filter((row) => !row.alreadyHere).map((row) => row.id)));
		});
		if (!ok) setPreview(null);
	}

	async function applyImport(replace: boolean): Promise<void> {
		if (!preview || picked.size === 0) return;
		// Rows already here cannot be ticked. Replace still takes them, or it would remove sources the file lists.
		const here = replace ? preview.sources.filter((row) => row.alreadyHere).map((row) => row.id) : [];
		const data = preview.data;
		const pick = [...picked, ...here];
		showToast({
			key: "share-import",
			text: replace ? t("sources.share.replacing", { count: pick.length }) : t("sources.share.adding", { count: picked.size }),
			// Nothing has run yet: Undo only drops the toast.
			undo: () => {},
			commit: async () => {
				try {
					const result = await sourcesImportApply(data, pick, replace);
					const done = t("sources.share.done", { added: result.added, updated: result.updated });
					showToast({
						key: "share-import-done",
						tone: "done",
						text: result.skipped > 0 ? `${done} ${t("sources.share.skipped", { n: result.skipped })}` : done,
					});
				} catch (cause) {
					showToast({ key: "share-import-done", tone: "error", text: ipcMessage(cause, t("sources.share.error")) });
				} finally {
					onApplied();
				}
			},
		});
		onQueued();
	}

	// Memoized Functions
	const loadExport = useEffectEvent(() => run(async () => setExportText(JSON.stringify(await sourcesExport(), null, 2))));

	// Effects — the parent remounts this dialog (key) when it opens, so only the export is fetched here.
	useEffect(() => {
		if (!open || tab !== "export") return;
		void loadExport();
	}, [open, tab]);

	return { tab, busy, note, error, picked, preview, exportText, importText, showTab, togglePick, copyExport, readImport, applyImport, setImportText };
}
