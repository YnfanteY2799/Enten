import { byMode, isRemote, SHARE_FILE, shareable, type ShareGroup, type SharedRepo, type SharedSource } from "./shareList.ts";
import { sourcesExport, sourcesExportSave, type ExportedSources } from "@/api/Sources/index.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { save as pickSavePath } from "@tauri-apps/plugin-dialog";
import { showToast } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

export type ShareExport = {
	/** The list as it leaves this computer, without what was unticked. Empty until it is read. */
	text: string;
	loading: boolean;
	copied: boolean;
	/** The save dialog is open, or the file is being written. */
	saving: boolean;
	error: string | null;
	/** Everything installed, both modes; `null` until it is read, or when that failed. */
	mine: ReadonlyArray<SharedSource> | null;
	groups: ReadonlyArray<ShareGroup<SharedSource>>;
	repos: ReadonlyArray<SharedRepo>;
	/** Ids of sources, and `repoKey` of repositories, that stay out of the list. */
	leftOut: ReadonlySet<string>;
	sourceCount: number;
	repoCount: number;
	/** Ticks all of `keys`, or unticks them. */
	include: (keys: ReadonlyArray<string>, on: boolean) => void;
	copy: () => Promise<void>;
	save: () => Promise<void>;
};

const COPIED_MS = 2000;

/**
 * The Export side of Share your list (F88): reads the list once, lets the user leave things out, and copies or saves it.
 *
 * @example
 * ```ts
 * const list = useShareExport(open);
 * ```
 */
export default function useShareExport(open: boolean): ShareExport {
	// State
	const [data, setData] = useState<ExportedSources | null>(null);
	const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
	const [copied, setCopied] = useState<boolean>(false);
	const [saving, setSaving] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Memoized Constants
	const chosen = useMemo(() => (data ? shareable(data, leftOut) : null), [data, leftOut]);
	const text = useMemo(() => (chosen ? JSON.stringify(chosen, null, 2) : ""), [chosen]);
	const groups = useMemo(() => byMode(data?.sources ?? [], (source) => source), [data]);
	const repos = useMemo(() => (data?.repos ?? []).filter((repo) => isRemote(repo.url)), [data]);

	// Memoized Functions
	const failed = useEffectEvent((cause: unknown): void => setError(ipcMessage(cause, t("sources.share.exportError"))));

	// Effects — the parent remounts the dialog each time it opens, so one read is enough.
	useEffect(() => {
		if (!open) return;
		let live = true;
		sourcesExport().then(
			(next) => {
				if (live) setData(next);
			},
			(cause: unknown) => {
				if (live) failed(cause);
			},
		);
		return (): void => {
			live = false;
		};
	}, [open]);

	useEffect(() => {
		if (!copied) return;
		const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
		return (): void => window.clearTimeout(timer);
	}, [copied]);

	// Functions
	function include(keys: ReadonlyArray<string>, on: boolean): void {
		setCopied(false);
		setLeftOut((prev) => {
			const next = new Set(prev);
			for (const key of keys) {
				if (on) next.delete(key);
				else next.add(key);
			}
			return next;
		});
	}

	async function copy(): Promise<void> {
		setError(null);
		try {
			await navigator.clipboard.writeText(text);
			setCopied(true);
		} catch {
			setError(t("sources.share.copyError"));
		}
	}

	/** Asks where, then writes the list there. Closing the save dialog without a place changes nothing. */
	async function save(): Promise<void> {
		if (!chosen) return;
		setError(null);
		setSaving(true);
		try {
			const path = await pickSavePath({ defaultPath: SHARE_FILE, filters: [{ name: t("sources.share.fileKind"), extensions: ["json"] }] });
			if (!path) return;
			await sourcesExportSave(path, chosen);
			showToast({ key: "share-saved", tone: "done", text: t("sources.share.saved", { file: path.split(/[\\/]/).pop() ?? SHARE_FILE }) });
		} catch (cause) {
			setError(t(ipcCode(cause) === "share_name" ? "sources.share.saveName" : "sources.share.saveError"));
		} finally {
			setSaving(false);
		}
	}

	return {
		text,
		copied,
		saving,
		error,
		groups,
		repos,
		leftOut,
		include,
		copy,
		save,
		mine: data?.sources ?? null,
		loading: data === null && error === null,
		sourceCount: chosen?.sources.length ?? 0,
		repoCount: chosen?.repos.length ?? 0,
	};
}
