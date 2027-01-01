import { byMode, canPick, groupState, needsKey, type ImportRow } from "../utils/shareList.ts";
import { groupPlaces } from "../utils/shareMotion.ts";
import { ShareGroup, ShareSourceRow } from "./ShareRows.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FileArrowUpIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m, useReducedMotion } from "motion/react";
import { useRef, type ReactNode } from "react";

import type { ImportHow, ShareImport } from "../utils/useShareImport.ts";

/** Names of the removed sources that are spelled out; the rest is a number. */
const NAMED = 3;

type ShareImportPanelProps = {
	incoming: ShareImport;
	/** A file or text is over the window, and this dialog takes it. */
	dragging: boolean;
};

/**
 * Import (F88): paste, choose or drop a list, then tick what to take and say whether it joins yours or takes its place.
 *
 * @example
 * ```tsx
 * <ShareImportPanel incoming={incoming} dragging={dragging} />
 * ```
 */
export default function ShareImportPanel({ incoming, dragging }: ShareImportPanelProps): ReactNode {
	return incoming.read ? <ImportChoice incoming={incoming} dragging={dragging} /> : <ImportText incoming={incoming} dragging={dragging} />;
}

/** The box a list goes into. A paste is read at once; typing waits for *Read it*. */
function ImportText({ incoming, dragging }: ShareImportPanelProps): ReactNode {
	// Refs
	const fileRef = useRef<HTMLInputElement>(null);
	/** The change that follows is a paste. */
	const pastedRef = useRef<boolean>(false);

	// Hooks
	const { t } = useIntl();

	// Functions
	function change(next: string): void {
		incoming.setText(next);
		if (pastedRef.current) void incoming.readText(next);
		pastedRef.current = false;
	}

	return (
		<div
			data-share-import
			className={cn(
				"flex flex-col rounded-2xl border border-dashed transition-colors",
				dragging ? "border-primary bg-primary/[0.06]" : "border-foreground/25 bg-foreground/[0.02] focus-within:border-primary",
			)}
		>
			<textarea
				spellCheck={false}
				data-import-text
				value={incoming.text}
				readOnly={incoming.reading}
				aria-label={t("sources.share.pasteLabel")}
				placeholder={t("sources.share.paste")}
				onPaste={(): void => {
					pastedRef.current = true;
				}}
				onChange={(event): void => change(event.target.value)}
				className="h-44 w-full resize-none [scrollbar-width:thin] bg-transparent p-4 font-mono text-[12px] leading-relaxed text-foreground outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-muted-foreground"
			/>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/60 px-3 py-2.5">
				<Button type="button" variant="outline" className="rounded-full bg-transparent px-4 text-[14px]" onClick={(): void => fileRef.current?.click()}>
					<FileArrowUpIcon aria-hidden className="size-4" />
					{t("sources.share.choose")}
				</Button>
				<span className="text-[13px] text-muted-foreground">{t(dragging ? "sources.share.dropNow" : "sources.share.dropHint")}</span>
				<input
					hidden
					type="file"
					ref={fileRef}
					accept=".json,application/json"
					onChange={(event): void => {
						const file = event.target.files?.[0];
						// Cleared, so choosing the same file again still counts as a change.
						event.target.value = "";
						if (file) void incoming.readFile(file);
					}}
				/>
			</div>
		</div>
	);
}

/** What the list holds, each source with what taking it asks for. */
function ImportChoice({ incoming, dragging }: ShareImportPanelProps): ReactNode {
	// Hooks
	const { t, locale } = useIntl();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const { read, rows, picked, how, removed, repos } = incoming;
	const replace = how === "replace";
	const groups = byMode(rows, (row) => row.source);
	const places = groupPlaces(groups);
	const exported = read ? exportedOn(read.data.exported, locale) : null;
	const named = removed.slice(0, NAMED).map((source) => source.name);
	const more = removed.length - named.length;
	const names = (more > 0 ? [...named, t("sources.share.more", { n: more })] : named).join(", ");

	// Functions
	function noteFor(row: ImportRow): { note: string | null; noteTone: "quiet" | "warning" } {
		switch (row.status) {
			case "here":
				return { note: t("sources.share.note.here"), noteTone: "quiet" };
			case "repo":
				return { note: t("sources.share.note.repo"), noteTone: "warning" };
			case "wasm":
				return { note: t("sources.share.note.wasm"), noteTone: "quiet" };
			case "file":
				return { note: t("sources.share.note.file"), noteTone: "quiet" };
			default:
				return { note: needsKey(row.source) ? t("sources.share.note.needsKey") : null, noteTone: "warning" };
		}
	}

	return (
		<m.div
			animate="shown"
			data-import-preview
			initial={reduced ? "shown" : "hidden"}
			className={cn("flex flex-col gap-4 rounded-2xl transition-shadow", dragging && "ring-2 ring-primary")}
		>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3">
				<p className="text-[14px] font-medium">
					{t("sources.share.found", {
						sources: rows.length,
						fresh: rows.filter((row) => row.status !== "here").length,
					})}
					{exported && <span className="font-normal text-muted-foreground"> {t("sources.share.exportedOn", { date: exported })}</span>}
				</p>
				<button
					type="button"
					onClick={incoming.edit}
					className="rounded-md text-[13px] font-medium text-foreground/75 underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				>
					{t("sources.share.another")}
				</button>
			</div>

			<div className="flex flex-col gap-2 px-3">
				<Segmented<ImportHow>
					size="sm"
					value={how}
					onValueChange={incoming.setHow}
					aria-label={t("sources.share.how")}
					className="self-start"
					options={[
						{ value: "add", label: t("sources.share.add") },
						{ value: "replace", label: t("sources.share.replace") },
					]}
				/>
				<p
					role="status"
					data-import-effect
					className={cn("text-[13px] leading-relaxed", removed.length > 0 ? "text-amber-800 dark:text-amber-400" : "text-muted-foreground")}
				>
					{!replace
						? t("sources.share.addHint")
						: removed.length > 0
							? t("sources.share.replaceRemoves", { count: removed.length, names })
							: t(incoming.removalKnown ? "sources.share.replaceHint" : "sources.share.replaceUnknown")}
				</p>
			</div>

			{repos.length > 0 && (
				<section aria-label={t("sources.share.newRepos")} className="mx-3 rounded-2xl border border-border/70 bg-foreground/[0.025] px-4 py-3">
					<h3 className="text-[13px] font-semibold">{t("sources.share.newRepos")}</h3>
					<p className="mt-0.5 text-[13px] text-muted-foreground">{t("sources.share.newReposHint")}</p>
					<ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
						{repos.map((repo) => (
							<li key={repo.url} className="flex items-center gap-3">
								<span className="min-w-0 flex-1">
									<span className="block truncate text-[14px] font-medium">{repo.name}</span>
									{repo.name !== repo.url && <span className="block truncate text-[12px] text-muted-foreground">{repo.url}</span>}
								</span>
								<Button
									type="button"
									variant="outline"
									disabled={incoming.repoBusy !== null}
									className="rounded-full bg-transparent px-4 text-[13.5px]"
									aria-label={t("sources.share.lookInside", { name: repo.name })}
									onClick={(): void => void incoming.lookInside(repo.url)}
								>
									{incoming.repoBusy === repo.url ? t("sources.repos.looking") : t("sources.repos.lookInside")}
								</Button>
							</li>
						))}
					</ul>
				</section>
			)}

			{groups.map((group, at) => {
				const open = group.rows.filter((row) => canPick(row, replace)).map((row) => row.source.id);
				return (
					<ShareGroup
						key={group.mode}
						place={places[at]}
						title={t(`sources.file.mode.${group.mode}`)}
						count={t("sources.share.countOf", { n: open.filter((id) => picked.has(id)).length, total: group.rows.length })}
						state={open.length > 0 ? groupState(open, (id) => picked.has(id)) : undefined}
						onToggle={(on): void => incoming.include(open, on)}
					>
						{group.rows.map((row, index) => (
							<ShareSourceRow
								key={row.source.id}
								source={row.source}
								place={places[at] + 1 + index}
								checked={picked.has(row.source.id)}
								disabled={!canPick(row, replace)}
								onToggle={(on): void => incoming.include([row.source.id], on)}
								{...noteFor(row)}
							/>
						))}
					</ShareGroup>
				);
			})}

			{read && read.skippedSecrets > 0 && (
				<p className="px-3 text-[13px] text-muted-foreground">{t("sources.share.skippedSecrets", { n: read.skippedSecrets })}</p>
			)}
		</m.div>
	);
}

/** The file's own date (`2026-12-05`) in the app's language, or `null` when it is not one. */
function exportedOn(day: string, locale: string): string | null {
	const at = new Date(`${day}T12:00:00`);
	return Number.isNaN(at.getTime()) ? null : new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(at);
}
