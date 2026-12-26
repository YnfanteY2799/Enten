import { groupState, ShareGroup, ShareSourceRow } from "./ShareRows.tsx";
import { needsKey, repoKey, staysHere } from "../utils/shareList.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { CaretRightIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ShareExport } from "../utils/useShareExport.ts";
import type { SharedSource } from "../utils/shareList.ts";
import type { ReactNode } from "react";

/**
 * Export (F88): what goes in the list, everything ticked, by mode. The file itself is one fold away.
 *
 * @example
 * ```tsx
 * <ShareExportPanel list={useShareExport(open)} />
 * ```
 */
export default function ShareExportPanel({ list }: { list: ShareExport }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { groups, repos, leftOut, include } = list;
	const isOn = (key: string): boolean => !leftOut.has(key);
	const repoKeys = repos.map((repo) => repoKey(repo.url));

	// Functions
	function noteFor(source: SharedSource): string | null {
		if (staysHere(source)) return t("sources.share.note.staysHere");
		return needsKey(source) ? t("sources.share.note.keyStays") : null;
	}

	function countOf(keys: ReadonlyArray<string>): string {
		return t("sources.share.countOf", { n: keys.filter(isOn).length, total: keys.length });
	}

	if (list.loading) {
		return (
			<p role="status" className="px-3 py-10 text-center text-[13.5px] text-muted-foreground">
				{t("sources.share.reading")}
			</p>
		);
	}
	if (list.mine === null) return null;
	if (groups.length === 0 && repos.length === 0) return <EmptyNote>{t("sources.share.nothing")}</EmptyNote>;

	return (
		<div className="flex flex-col gap-3" data-share-export>
			{groups.map(({ mode, rows }) => {
				const ids = rows.map((source) => source.id);
				return (
					<ShareGroup
						key={mode}
						title={t(`sources.file.mode.${mode}`)}
						count={countOf(ids)}
						state={groupState(ids, isOn)}
						onToggle={(on): void => include(ids, on)}
					>
						{rows.map((source) => (
							<ShareSourceRow
								key={source.id}
								source={source}
								note={noteFor(source)}
								checked={isOn(source.id)}
								onToggle={(on): void => include([source.id], on)}
							/>
						))}
					</ShareGroup>
				);
			})}
			{repos.length > 0 && (
				<ShareGroup title={t("sources.tabs.repos")} count={countOf(repoKeys)} state={groupState(repoKeys, isOn)} onToggle={(on): void => include(repoKeys, on)}>
					{repos.map((repo) => (
						<li key={repo.url} className="rounded-xl transition-colors hover:bg-foreground/[0.035]">
							<Checkbox
								checked={isOn(repoKey(repo.url))}
								onCheckedChange={(next): void => include([repoKey(repo.url)], next === true)}
								labelClassName="flex min-h-12 w-full cursor-pointer gap-3 px-3 py-1.5"
								label={
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[14px] leading-snug font-medium">{repo.name}</span>
										<span className="mt-0.5 block truncate text-[12px] leading-snug font-normal text-muted-foreground">{repo.url}</span>
									</span>
								}
							/>
						</li>
					))}
				</ShareGroup>
			)}
			<details className="group mx-3 border-t border-border/60 pt-3">
				<summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-[13px] font-medium text-foreground/80 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
					<CaretRightIcon aria-hidden weight="bold" className="size-3 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
					{t("sources.share.seeText")}
				</summary>
				<textarea
					readOnly
					data-export-text
					value={list.text}
					aria-label={t("sources.share.fileText")}
					onFocus={(event): void => event.currentTarget.select()}
					className="mt-2.5 h-44 w-full resize-none [scrollbar-width:thin] rounded-2xl border border-border bg-foreground/[0.03] p-3 font-mono text-[11.5px] leading-relaxed text-foreground outline-none focus-visible:border-primary"
				/>
			</details>
		</div>
	);
}
