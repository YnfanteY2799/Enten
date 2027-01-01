import {
	reposAdd,
	reposListOptions,
	reposCheckUpdates,
	reposPreview,
	reposRefresh,
	reposRemove,
	reposSetAutoUpdate,
	reposTrustKey,
	sourcesAvailableOptions,
	sourcesList,
	type Repo,
	type RepoPreview,
	type Source,
} from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { showToast } from "@/stores/undoStore.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import RepoPreviewDialog from "./RepoPreviewDialog.tsx";
import LegalNote from "@/components/ui/LegalNote.tsx";
import RepoAddBox from "./RepoAddBox.tsx";
import RepoRow from "./RepoRow.tsx";
import { pendingUpdates } from "../utils/updates.ts";
import useSourcesRefresh from "../utils/useSourcesRefresh.ts";

import type { Mode } from "@/types/common.ts";

type ReposTabProps = {
	mode: Mode;
	repos: ReadonlyArray<Repo>;
	/** The mode's installed sources: a repository's *n updates* counts the ones installed from it. */
	sources: ReadonlyArray<Source>;
	onChanged: () => void;
	/** The *n updates* pill and the toast after *Check for updates*. */
	onOpenAvailable: () => void;
};

/**
 * Repositories tab: Look inside → trust preview → add; list / refresh / remove. Each row says when its index was
 * last fetched and, for the current mode, how many of the sources installed from it have a newer version (F85).
 */
export default function ReposTab({ mode, repos, sources, onChanged, onOpenAvailable }: ReposTabProps): ReactNode {
	// State
	const [busy, setBusy] = useState<"look" | "add" | "refresh" | string | null>(null);
	const [preview, setPreview] = useState<RepoPreview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [repoUrl, setRepoUrl] = useState<string>("");
	const [status, setStatus] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	const { refreshUpdates } = useSourcesRefresh(mode);
	const autoByDefault = useSettingsSlice("sources").value.autoUpdate;
	const [searchParams, patchParams] = useUrlParams();
	/** `&preview=<repo url or host>`: the repository being looked inside. */
	const linked = searchParams.get("preview");
	const { data: plugins = [] } = useQuery({ ...sourcesAvailableOptions(mode), enabled: isTauriRuntime() && repos.length > 0 });

	// Memoized Constants
	const updatesByRepo = useMemo(() => {
		const counts = new Map<string, number>();
		for (const plugin of pendingUpdates(plugins, sources)) counts.set(plugin.repoUrl, (counts.get(plugin.repoUrl) ?? 0) + 1);
		return counts;
	}, [plugins, sources]);

	// Constants
	const anyBusy = busy !== null;

	// Effects — a new `&preview=` (a link, or *Look inside*) fills the box and looks.
	const lookAt = useEffectEvent((url: string): void => {
		setRepoUrl(url);
		void look(url);
	});

	useEffect(() => {
		if (linked) lookAt(linked);
	}, [linked]);

	// Functions
	/** *Look inside* puts the address in the URL (`&preview=`); the effect below reads it, so a link does the same. */
	function lookInside(): void {
		const url = repoUrl.trim();
		if (!url) {
			setError(t("setup.sources.repoNeedUrl"));
			return;
		}
		if (url === linked) void look(url);
		else patchParams({ preview: url });
	}

	async function look(url: string): Promise<void> {
		setBusy("look");
		setError(null);
		setStatus(null);
		try {
			const next = await reposPreview(url);
			setPreview(next);
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.repoError")));
			// The error stays on the tab; the address lets go, so the same link can be tried again.
			patchParams({ preview: null });
		} finally {
			setBusy(null);
		}
	}

	function closePreview(): void {
		setPreview(null);
		patchParams({ preview: null });
	}

	/** *Trust the new key* (or trust it unsigned) for an added repository whose key changed; its waiting updates follow. */
	async function trustKey(publicKey: string | null): Promise<void> {
		if (!preview) return;
		setBusy("add");
		setError(null);
		try {
			const repo = await reposTrustKey(preview.url, publicKey);
			closePreview();
			setRepoUrl("");
			onChanged();
			showToast({ key: `repo-trusted-${repo.url}`, tone: "done", text: t("sources.repos.key.trustedToast", { name: repo.name || repo.url }) });
			await refreshUpdates();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.repos.key.trustError")));
			closePreview();
		} finally {
			setBusy(null);
		}
	}

	/** *Try again* on a repository whose last refresh failed: fetches just that one. */
	async function retry(repo: Repo): Promise<void> {
		setBusy(repo.url);
		setError(null);
		try {
			await reposRefresh(repo.url);
		} catch {
			// Its row says why, from the note the refresh left.
		} finally {
			onChanged();
			setBusy(null);
		}
	}

	async function confirmAdd(): Promise<void> {
		if (!preview) return;
		setBusy("add");
		setError(null);
		try {
			const repo = await reposAdd(preview.url, !preview.signed);
			setStatus(
				t("setup.sources.repoAdded", {
					name: repo.name,
					count: repo.pluginCount,
					signed: repo.signed ? t("setup.sources.signed") : t("setup.sources.unsigned"),
				}),
			);
			closePreview();
			setRepoUrl("");
			onChanged();
			// F89: nothing is installed from it yet, so Undo is removing it again.
			showToast({
				key: `repo-added-${repo.url}`,
				text: t("undo.added", { name: repo.name || repo.url }),
				undo: () => {
					setStatus(null);
					void reposRemove(repo.url)
						.catch((cause: unknown) => setError(ipcMessage(cause, t("sources.repos.removeError"))))
						.finally(onChanged);
				},
			});
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.repoError")));
		} finally {
			setBusy(null);
		}
	}

	/**
	 * *Check for updates*: fetches every index (auto-updating repositories then install what they may), then says in
	 * a toast how many of this mode's sources changed version and how many still have a newer one.
	 */
	async function refreshAll(): Promise<void> {
		setBusy("refresh");
		setError(null);
		const before = new Map(sources.map((source) => [source.id, source.version]));
		let failed = false;
		try {
			await reposRefresh();
		} catch {
			// Each repository that failed says why on its own row.
			failed = true;
			setError(t("sources.repos.refreshSome"));
		}
		// One repository failing does not stop the others from updating: count what happened either way.
		try {
			const [after, pending] = await Promise.all([sourcesList(mode, true), reposCheckUpdates()]);
			const updated = after.filter((source) => before.has(source.id) && before.get(source.id) !== source.version).length;
			const waiting = new Set(pending.filter((one) => one.mode === mode).map((one) => one.id)).size;
			if (!failed || updated > 0 || waiting > 0) {
				showToast({
					key: `repos-checked-${mode}`,
					text: checkSummary(updated, waiting),
					tone: "done",
					action: waiting > 0 ? { label: t("sources.updates.openAvailable"), run: onOpenAvailable } : undefined,
				});
			}
		} catch {
			// The list below still refreshes; the toast is only a summary.
		} finally {
			onChanged();
			await refreshUpdates();
			setBusy(null);
		}
	}

	function checkSummary(updated: number, waiting: number): string {
		if (updated === 0 && waiting === 0) return t("sources.repos.checked.none");
		if (updated === 0) return t("sources.repos.checked.pending", { count: waiting });
		const done = t("sources.updates.done", { count: updated });
		return waiting > 0 ? `${done} ${t("sources.repos.checked.more", { count: waiting })}` : done;
	}

	/** F85: the row's switch; shown at once, put back if Enten refuses it. */
	async function setAutoUpdate(repo: Repo, auto: boolean): Promise<void> {
		setError(null);
		const put = (next: boolean | null): void => {
			queryClient.setQueryData(reposListOptions().queryKey, (prev) => prev?.map((one) => (one.url === repo.url ? { ...one, autoUpdate: next } : one)));
		};
		put(auto);
		try {
			await reposSetAutoUpdate(repo.url, auto);
		} catch (cause) {
			put(repo.autoUpdate);
			setError(ipcMessage(cause, t("sources.repos.autoUpdateError")));
		}
	}

	/** Leaves the list now; the real remove waits for the undo toast to run out (F170). */
	function removeRepo(repo: Repo): void {
		setError(null);
		removeLater({
			key: `repo-${repo.url}`,
			text: t("undo.removed", { name: repo.name || repo.url }),
			remove: () => reposRemove(repo.url),
			forget: () => {
				queryClient.setQueryData(reposListOptions().queryKey, (prev) => prev?.filter((one) => one.url !== repo.url));
				onChanged();
			},
			failed: (cause) => ipcMessage(cause, t("sources.repos.removeError")),
		});
	}

	return (
		<div className="flex flex-col gap-5">
			<RepoAddBox
				url={repoUrl}
				status={status}
				disabled={anyBusy}
				onLook={lookInside}
				looking={busy === "look"}
				onUrl={(value): void => {
					setRepoUrl(value);
					setError(null);
					setStatus(null);
				}}
			/>

			<div className="flex items-center justify-between gap-3">
				<p className="text-[13px] text-muted-foreground">{t("sources.repos.count", { count: repos.length })}</p>
				<Button
					size="sm"
					type="button"
					variant="outline"
					className="rounded-full"
					onClick={(): void => void refreshAll()}
					disabled={anyBusy || repos.length === 0}
				>
					{busy === "refresh" ? t("sources.repos.refreshing") : t("sources.repos.refresh")}
				</Button>
			</div>

			{repos.length === 0 ? (
				<EmptyNote>{t("sources.repos.empty")}</EmptyNote>
			) : (
				<ul className="divide-y divide-border/60">
					{repos.map((repo) => (
						<RepoRow
							key={repo.url}
							repo={repo}
							disabled={anyBusy}
							retrying={busy === repo.url}
							autoByDefault={autoByDefault}
							updates={updatesByRepo.get(repo.url) ?? 0}
							onRetry={(): void => void retry(repo)}
							onRemove={(): void => removeRepo(repo)}
							onOpenAvailable={onOpenAvailable}
							onLookAgain={(): void => patchParams({ preview: repo.url })}
							onAutoUpdate={(next): void => void setAutoUpdate(repo, next)}
						/>
					))}
				</ul>
			)}

			<FormError>{error}</FormError>

			<LegalNote />

			<RepoPreviewDialog
				preview={preview}
				busy={busy === "add"}
				onOpenChange={(open): void => {
					if (!open) closePreview();
				}}
				onConfirm={(): void => void confirmAdd()}
				onTrust={(publicKey): void => void trustKey(publicKey)}
			/>
		</div>
	);
}
