import { ipcCode, ipcMessage } from "../utils/index.ts";
import SourcesRepoPanel from "@/components/pages/Setup/parts/SourcesRepoPanel.tsx";
import { reposAdd, reposRemove, reposRefresh, type Repo } from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import LegalNote from "./LegalNote.tsx";

type ReposTabProps = {
	repos: ReadonlyArray<Repo>;
	onChanged: () => void;
};

/**
 * Repositories tab: paste an address, confirm unsigned, list / refresh / remove.
 *
 * Trap: full "Look before you trust" preview (`repos_preview`) is planned IPC — until then we reuse Setup's add + unsigned confirm.
 *
 * @example
 * ```tsx
 * <ReposTab repos={repos} onChanged={invalidate} />
 * ```
 */
export default function ReposTab({ repos, onChanged }: ReposTabProps): ReactNode {
	// State
	const [busy, setBusy] = useState<"add" | "refresh" | string | null>(null);
	const [unsignedPrompt, setUnsignedPrompt] = useState<boolean>(false);
	const [repoAdded, setRepoAdded] = useState<Repo | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [repoUrl, setRepoUrl] = useState<string>("");

	// Hooks
	const t = useT();

	// Constants
	const anyBusy = busy !== null;

	// Functions
	async function addRepo(confirmUnsigned: boolean): Promise<void> {
		const url = repoUrl.trim();
		if (!url) {
			setError(t("setup.sources.repoNeedUrl"));
			return;
		}
		setBusy("add");
		setError(null);
		setUnsignedPrompt(false);
		try {
			if (!isTauriRuntime()) {
				setRepoAdded({ url, name: url, signed: !confirmUnsigned, publicKey: null, pluginCount: 0, local: false });
				onChanged();
				return;
			}
			const repo = await reposAdd(url, confirmUnsigned);
			setRepoAdded(repo);
			setRepoUrl("");
			onChanged();
		} catch (cause) {
			if (!confirmUnsigned && ipcCode(cause) === "unsigned_repo") {
				setUnsignedPrompt(true);
				setError(t("setup.sources.repoUnsigned"));
			} else {
				setError(ipcMessage(cause, t("setup.sources.repoError")));
			}
		} finally {
			setBusy(null);
		}
	}

	async function refreshAll(): Promise<void> {
		setBusy("refresh");
		setError(null);
		try {
			if (isTauriRuntime()) await reposRefresh();
			onChanged();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.repos.refreshError")));
		} finally {
			setBusy(null);
		}
	}

	async function removeRepo(url: string): Promise<void> {
		setBusy(url);
		setError(null);
		try {
			if (isTauriRuntime()) await reposRemove(url);
			onChanged();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.repos.removeError")));
		} finally {
			setBusy(null);
		}
	}

	return (
		<div className="flex flex-col gap-5">
			<SourcesRepoPanel
				repoUrl={repoUrl}
				onRepoUrlChange={(value: string): void => {
					setRepoUrl(value);
					setUnsignedPrompt(false);
					setRepoAdded(null);
					setError(null);
				}}
				busy={anyBusy}
				repoBusy={busy === "add"}
				unsignedPrompt={unsignedPrompt}
				repoAdded={repoAdded}
				onAdd={(confirmUnsigned: boolean): void => void addRepo(confirmUnsigned)}
			/>
			<div className="flex items-center justify-between gap-3">
				<p className="text-[13px] text-muted-foreground">{t("sources.repos.count", { count: repos.length })}</p>
				<Button type="button" variant="outline" size="sm" disabled={anyBusy || repos.length === 0} className="rounded-full" onClick={(): void => void refreshAll()}>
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
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={anyBusy}
								className="rounded-full text-destructive"
								onClick={(): void => void removeRepo(repo.url)}
							>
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
		</div>
	);
}
