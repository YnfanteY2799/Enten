import { reposAdd, reposPreview, reposRemove, reposRefresh, type Repo, type RepoPreview } from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import RepoPreviewDialog from "./RepoPreviewDialog.tsx";
import LegalNote from "@/components/ui/LegalNote.tsx";

type ReposTabProps = { repos: ReadonlyArray<Repo>; onChanged: () => void };

/**
 * Repositories tab: Look inside → trust preview → add; list / refresh / remove.
 */
export default function ReposTab({ repos, onChanged }: ReposTabProps): ReactNode {
	// State
	const [busy, setBusy] = useState<"look" | "add" | "refresh" | string | null>(null);
	const [preview, setPreview] = useState<RepoPreview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [repoUrl, setRepoUrl] = useState<string>("");
	const [status, setStatus] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const anyBusy = busy !== null;

	// Functions
	async function lookInside(): Promise<void> {
		const url = repoUrl.trim();
		if (!url) {
			setError(t("setup.sources.repoNeedUrl"));
			return;
		}
		setBusy("look");
		setError(null);
		setStatus(null);
		try {
			const next = await reposPreview(url);
			setPreview(next);
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.repoError")));
		} finally {
			setBusy(null);
		}
	}

	async function confirmAdd(): Promise<void> {
		if (!preview) return;
		setBusy("add");
		setError(null);
		try {
			const repo = await reposAdd(preview.url, !preview.signed);
			setStatus(t("setup.sources.repoAdded", { name: repo.name, count: repo.pluginCount, signed: repo.signed ? t("setup.sources.signed") : t("setup.sources.unsigned") }));
			setPreview(null);
			setRepoUrl("");
			onChanged();
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.repoError")));
		} finally {
			setBusy(null);
		}
	}

	async function refreshAll(): Promise<void> {
		setBusy("refresh");
		setError(null);
		try {
			await reposRefresh();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.repos.refreshError")));
		} finally {
			// One repository failing does not stop the others from updating.
			onChanged();
			setBusy(null);
		}
	}

	async function removeRepo(url: string): Promise<void> {
		setBusy(url);
		setError(null);
		try {
			await reposRemove(url);
			onChanged();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.repos.removeError")));
		} finally {
			setBusy(null);
		}
	}

	return (
		<div className="flex flex-col gap-5">
			<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
				<Input
					label={t("setup.sources.repoUrl")}
					onValueChange={(value: string): void => {
						setRepoUrl(value);
						setError(null);
						setStatus(null);
					}}
					labelPlacement="outside-top"
					placeholder="https://…"
					spellCheck={false}
					autoComplete="off"
					value={repoUrl}
				/>
				<div className="flex flex-wrap gap-2">
					<Button type="button" disabled={anyBusy || !repoUrl.trim()} className="rounded-full" onClick={(): void => void lookInside()}>
						{busy === "look" ? t("sources.repos.looking") : t("sources.repos.lookInside")}
					</Button>
				</div>
				{status && (
					<p role="status" className="text-[13px] text-foreground">
						{status}
					</p>
				)}
			</div>

			<div className="flex items-center justify-between gap-3">
				<p className="text-[13px] text-muted-foreground">{t("sources.repos.count", { count: repos.length })}</p>
				<Button size="sm" type="button" variant="outline" className="rounded-full" onClick={(): void => void refreshAll()} disabled={anyBusy || repos.length === 0}>
					{busy === "refresh" ? t("sources.repos.refreshing") : t("sources.repos.refresh")}
				</Button>
			</div>

			{repos.length === 0 ? (
				<p className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-[13.5px] text-muted-foreground">{t("sources.repos.empty")}</p>
			) : (
				<ul className="divide-y divide-border/60">
					{repos.map((repo) => (
						<li key={repo.url} className="flex flex-wrap items-center gap-3 py-3.5">
							<div className="min-w-0 flex-1">
								<div className="truncate text-[14.5px] font-medium">{repo.name}</div>
								<div className="mt-0.5 truncate text-[12px] text-muted-foreground">{repo.url}</div>
								<div className="mt-1 flex flex-wrap gap-2 text-[11.5px]">
									<span className={repo.signed ? "text-foreground/80" : "font-medium text-amber-600 dark:text-amber-400"}>
										{repo.signed ? t("setup.sources.signed") : t("setup.sources.unsigned")}
									</span>
									<span className="text-muted-foreground">
										{t("sources.repos.plugins", { count: repo.pluginCount })}
										{repo.local ? ` · ${t("sources.repos.local")}` : ""}
									</span>
								</div>
							</div>
							<Button size="sm" type="button" variant="ghost" disabled={anyBusy} className="rounded-full text-destructive" onClick={(): void => void removeRepo(repo.url)}>
								{busy === repo.url ? t("sources.repos.removing") : t("sources.repos.remove")}
							</Button>
						</li>
					))}
				</ul>
			)}

			{error && (
				<p role="alert" className="text-[12.5px] text-destructive">
					{error}
				</p>
			)}

			<LegalNote />

			<RepoPreviewDialog
				preview={preview}
				busy={busy === "add"}
				onOpenChange={(open): void => {
					if (!open) setPreview(null);
				}}
				onConfirm={(): void => void confirmAdd()}
			/>
		</div>
	);
}
