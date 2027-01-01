import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { checkedWhen, failWords } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Repo } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type Translate = ReturnType<typeof useT>;

type RepoRowProps = {
	repo: Repo;
	/** How many of the sources installed from it have a newer version (F85). */
	updates: number;
	/** Something is under way on the tab. */
	disabled: boolean;
	/** This one is fetched again. */
	retrying: boolean;
	/** What a repository without a choice of its own does. */
	autoByDefault: boolean;
	onRetry: () => void;
	onRemove: () => void;
	/** Its key changed: look inside again. */
	onLookAgain: () => void;
	onOpenAvailable: () => void;
	onAutoUpdate: (next: boolean) => void;
};

/** Why a repository's updates wait, in a sentence for its row. */
function problemText(problem: NonNullable<Repo["problem"]>, t: Translate): string {
	const when = checkedWhen(problem.since, t);
	if (problem.kind !== "failing") return t(`sources.repos.problem.${problem.kind}`, { when });
	return t("sources.repos.problem.failing", { when, why: failWords(problem.reason, problem.error, t) ?? problem.error });
}

type RepoProblemProps = Pick<RepoRowProps, "disabled" | "retrying" | "onRetry" | "onLookAgain"> & { problem: NonNullable<Repo["problem"]> };

/** Why its updates wait, and what can be done: look at the new key, or try again. */
function RepoProblem({ problem, disabled, retrying, onRetry, onLookAgain }: RepoProblemProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px]" data-repo-problem={problem.kind}>
			<span
				title={problem.error}
				className={cn("font-medium", problem.kind === "failing" ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400")}
			>
				{problemText(problem, t)}
			</span>
			{problem.kind === "keyChanged" || problem.kind === "unsignedNow" ? (
				<button
					type="button"
					disabled={disabled}
					onClick={onLookAgain}
					className="rounded-full px-2.5 py-0.5 font-semibold text-primary ring-1 ring-primary/30 transition-colors hover:bg-primary/10 disabled:opacity-40"
				>
					{t("sources.repos.key.lookAgain")}
				</button>
			) : (
				<button
					type="button"
					disabled={disabled}
					onClick={onRetry}
					className="rounded-full px-2.5 py-0.5 font-medium text-foreground/80 ring-1 ring-border transition-colors hover:bg-foreground/[0.05] disabled:opacity-40"
				>
					{retrying ? t("sources.repos.refreshing") : t("sources.repos.tryAgain")}
				</button>
			)}
		</p>
	);
}

/**
 * One added repository: what it is, why its updates wait, and its own switch for updating by itself.
 *
 * @example
 * ```tsx
 * <RepoRow repo={repo} updates={2} disabled={false} retrying={false} autoByDefault onRetry={retry} onRemove={remove} onLookAgain={look} onOpenAvailable={open} onAutoUpdate={setAuto} />
 * ```
 */
export default function RepoRow(props: RepoRowProps): ReactNode {
	// Props
	const { repo, updates, disabled, retrying, autoByDefault, onRetry, onRemove, onLookAgain, onOpenAvailable, onAutoUpdate } = props;

	// Hooks
	const t = useT();

	return (
		<li className="flex flex-wrap items-center gap-3 py-3.5">
			{/* On a phone the name keeps a line of its own and the controls wrap under it. */}
			<div className="min-w-56 flex-1">
				<div className="truncate text-[14.5px] font-medium">{repo.name}</div>
				<div className="mt-0.5 truncate text-[12px] text-muted-foreground">{repo.url}</div>
				<div className="mt-1 flex flex-wrap gap-2 text-[11.5px]">
					<span className={repo.signed ? "text-foreground/80" : "font-medium text-amber-600 dark:text-amber-400"}>
						{repo.signed ? t("setup.sources.signed") : t("setup.sources.unsigned")}
					</span>
					<span className="text-muted-foreground">
						{t("sources.repos.plugins", { count: repo.pluginCount })}
						{repo.local ? ` · ${t("sources.repos.local")}` : ""}
						{!repo.local && repo.fetchedAt ? ` · ${t("sources.repos.fetched", { when: checkedWhen(repo.fetchedAt, t) })}` : ""}
					</span>
				</div>
				{repo.problem && <RepoProblem problem={repo.problem} disabled={disabled} retrying={retrying} onRetry={onRetry} onLookAgain={onLookAgain} />}
			</div>
			{updates > 0 && (
				<button
					type="button"
					data-repo-updates={repo.url}
					onClick={onOpenAvailable}
					aria-label={t("sources.repos.updatesFor", { count: updates, name: repo.name || repo.url })}
					className="inline-flex h-7 items-center rounded-full bg-primary/10 px-3 text-[12.5px] font-semibold text-primary ring-1 ring-primary/25 transition-colors hover:bg-primary/15"
				>
					{t("sources.repos.updates", { count: updates })}
				</button>
			)}
			{!repo.local && (
				<div className="flex items-center gap-2.5">
					<div className="text-right">
						<div className="text-[12.5px] font-medium">{t("sources.repos.autoUpdate")}</div>
						{repo.autoUpdate === null && <div className="text-[11.5px] text-muted-foreground">{t("sources.repos.autoUpdateFollows")}</div>}
					</div>
					<Switch
						checked={repo.autoUpdate ?? autoByDefault}
						disabled={disabled}
						ariaLabel={t("sources.repos.autoUpdateFor", { name: repo.name || repo.url })}
						onCheckedChange={onAutoUpdate}
					/>
				</div>
			)}
			<Button size="sm" type="button" variant="ghost" disabled={disabled} className="rounded-full text-destructive" onClick={onRemove}>
				{t("sources.repos.remove")}
			</Button>
		</li>
	);
}
