import { canPick, importRows, newRepos, removedByReplace, SHARE_FILE_MAX, type ImportRow, type SharedSource } from "./shareList.ts";
import {
	reposAdd,
	reposListOptions,
	reposPreview,
	reposRemove,
	sourcesImportApply,
	sourcesImportRead,
	sourcesInstall,
	type ExportedSources,
	type ImportRead,
	type RepoPreview,
} from "@/api/Sources/index.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

export type ImportHow = "add" | "replace";

export type ShareImport = {
	text: string;
	reading: boolean;
	error: string | null;
	/** What the text holds, once read. */
	read: ImportRead | null;
	how: ImportHow;
	rows: ReadonlyArray<ImportRow>;
	/** Ids that will be imported. */
	picked: ReadonlySet<string>;
	/** Yours that *Replace my list* would remove; empty for *Add*. */
	removed: ReadonlyArray<SharedSource>;
	/** Whether `removed` can be trusted: false while your own list could not be read. */
	removalKnown: boolean;
	/** Repositories the list names that are not here yet. */
	repos: ReadonlyArray<{ url: string; name: string }>;
	/** The repository being looked inside, before it is trusted. */
	look: RepoPreview | null;
	/** The address being fetched, or `add` while the looked-at one is added. */
	repoBusy: string | null;
	setText: (text: string) => void;
	setHow: (how: ImportHow) => void;
	/** Reads `text`, or what the box holds. */
	readText: (text?: string) => Promise<void>;
	readFile: (file: File) => Promise<void>;
	fail: (message: string) => void;
	/** Back to the text, to change it. */
	edit: () => void;
	include: (ids: ReadonlyArray<string>, on: boolean) => void;
	lookInside: (url: string) => Promise<void>;
	closeLook: () => void;
	addRepo: () => Promise<void>;
	apply: () => void;
};

type ImportPlan = { data: ExportedSources; pick: ReadonlyArray<string>; installs: ReadonlyArray<SharedSource>; replace: boolean };

/**
 * Installs the picked sources that come from a repository, then applies the list (feeds, settings, order).
 *
 * Why in this order: `sources_import_apply` only makes feeds. A source installed first is found there, and gets its settings from
 * the list like the ones that were here before. One that will not install is left out and counted.
 */
async function runImport({ data, pick, installs, replace }: ImportPlan): Promise<{ added: number; updated: number; skipped: number }> {
	const failed = new Set<string>();
	let lastError: unknown = null;
	for (const source of installs) {
		try {
			await sourcesInstall(source.repo ?? "", source.id);
		} catch (cause) {
			failed.add(source.id);
			lastError = cause;
		}
	}
	const rest = pick.filter((id) => !failed.has(id));
	if (rest.length === 0) throw lastError;
	const result = await sourcesImportApply(data, rest, replace);
	const installed = installs.length - failed.size;
	return { added: result.added + installed, updated: result.updated - installed, skipped: result.skipped + failed.size };
}

/**
 * The Import side of Share your list (F88): read a pasted, picked or dropped list, tick what to take, and add it to yours or put it
 * in its place. A repository it needs can be looked inside, trusted and added without leaving the dialog (F85).
 *
 * Adding or replacing waits for its undo toast to run out, like Remove (F89): Undo means nothing changed. A second toast says what
 * came of it.
 *
 * @example
 * ```ts
 * const incoming = useShareImport({ mine: list.mine, onChanged: refresh, onQueued: close });
 * ```
 */
export default function useShareImport({
	mine,
	onChanged,
	onQueued,
}: {
	/** Everything installed, both modes; `null` while unknown. */
	mine: ReadonlyArray<SharedSource> | null;
	/** Sources or repositories changed. */
	onChanged: () => void;
	/** The import is waiting on its undo toast: the dialog can close. */
	onQueued: () => void;
}): ShareImport {
	// State
	const [text, setTextState] = useState<string>("");
	const [read, setRead] = useState<ImportRead | null>(null);
	const [how, setHow] = useState<ImportHow>("add");
	/** Everything that can be taken starts ticked, also what a repository added meanwhile makes possible. */
	const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
	const [reading, setReading] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [look, setLook] = useState<RepoPreview | null>(null);
	const [repoBusy, setRepoBusy] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { data: added } = useQuery(reposListOptions());

	// Memoized Constants
	const addedUrls = useMemo(() => new Set((added ?? []).map((repo) => repo.url)), [added]);
	const rows = useMemo(() => (read ? importRows(read, addedUrls) : []), [read, addedUrls]);
	const repos = useMemo(() => (read ? newRepos(read, addedUrls) : []), [read, addedUrls]);
	const pickedRows = useMemo(() => rows.filter((row) => canPick(row, how === "replace") && !unticked.has(row.source.id)), [rows, how, unticked]);
	const picked = useMemo(() => new Set(pickedRows.map((row) => row.source.id)), [pickedRows]);
	const removed = useMemo(
		() =>
			how === "replace" && mine
				? removedByReplace(
						mine,
						pickedRows.map((row) => row.source),
					)
				: [],
		[how, mine, pickedRows],
	);

	// Functions
	function setText(next: string): void {
		setTextState(next);
		setError(null);
	}

	function edit(): void {
		setRead(null);
		setError(null);
	}

	async function readText(next: string = text): Promise<void> {
		if (!next.trim()) return;
		setTextState(next);
		setError(null);
		setRead(null);
		setReading(true);
		try {
			setRead(await sourcesImportRead(next.trim()));
			setUnticked(new Set());
		} catch (cause) {
			setError(ipcCode(cause) === "import_invalid" ? t("sources.share.notList") : ipcMessage(cause, t("sources.share.error")));
		} finally {
			setReading(false);
		}
	}

	async function readFile(file: File): Promise<void> {
		if (file.size > SHARE_FILE_MAX) {
			edit();
			setError(t("sources.share.notList"));
			return;
		}
		try {
			await readText(await file.text());
		} catch {
			setError(t("sources.file.readError"));
		}
	}

	function include(ids: ReadonlyArray<string>, on: boolean): void {
		setUnticked((prev) => {
			const next = new Set(prev);
			for (const id of ids) {
				if (on) next.delete(id);
				else next.add(id);
			}
			return next;
		});
	}

	async function lookInside(url: string): Promise<void> {
		setRepoBusy(url);
		setError(null);
		try {
			setLook(await reposPreview(url));
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.repoError")));
		} finally {
			setRepoBusy(null);
		}
	}

	async function addRepo(): Promise<void> {
		if (!look) return;
		setRepoBusy("add");
		setError(null);
		try {
			const repo = await reposAdd(look.url, !look.signed);
			onChanged();
			// F89: nothing is installed from it yet, so Undo is removing it again.
			showToast({
				key: `repo-added-${repo.url}`,
				text: t("undo.added", { name: repo.name || repo.url }),
				undo: () => {
					void reposRemove(repo.url)
						.catch((cause: unknown) => showToast({ key: `repo-added-${repo.url}`, tone: "error", text: ipcMessage(cause, t("sources.repos.removeError")) }))
						.finally(onChanged);
				},
			});
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.repoError")));
		} finally {
			setLook(null);
			setRepoBusy(null);
		}
	}

	function apply(): void {
		if (!read || picked.size === 0) return;
		const replace = how === "replace";
		const plan: ImportPlan = {
			replace,
			data: read.data,
			pick: [...picked],
			installs: pickedRows.filter((row) => row.status === "install").map((row) => row.source),
		};
		showToast({
			key: "share-import",
			text: t(replace ? "sources.share.replacing" : "sources.share.adding", { count: picked.size }),
			// Nothing has run yet: Undo only drops the toast.
			undo: () => {},
			commit: async () => {
				try {
					const result = await runImport(plan);
					const done = t("sources.share.done", { added: result.added, updated: result.updated });
					showToast({
						key: "share-import-done",
						tone: "done",
						text: result.skipped > 0 ? `${done} ${t("sources.share.skipped", { n: result.skipped })}` : done,
					});
				} catch (cause) {
					showToast({ key: "share-import-done", tone: "error", text: ipcMessage(cause, t("sources.share.error")) });
				} finally {
					onChanged();
				}
			},
		});
		onQueued();
	}

	return {
		text,
		reading,
		error,
		read,
		how,
		rows,
		picked,
		removed,
		removalKnown: mine !== null,
		repos,
		look,
		repoBusy,
		setText,
		setHow,
		readText,
		readFile,
		fail: setError,
		edit,
		include,
		lookInside,
		closeLook: (): void => setLook(null),
		addRepo,
		apply,
	};
}
