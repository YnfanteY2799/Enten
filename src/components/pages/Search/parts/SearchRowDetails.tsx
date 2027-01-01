import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { fileKind, KIND_ICON, type FileKind } from "@/utils/functions/fileKind.ts";
import { BellIcon, BellRingingIcon, CheckIcon, CopyIcon, FolderSimpleIcon } from "@phosphor-icons/react";
import { useMemo, useRef, type ReactNode } from "react";
import { fileLinks, torrentFilesOptions } from "../utils/torrentFiles.ts";
import { cn, formatSizeBytes, sourceMonogram } from "@/utils/functions/helpers.ts";
import { formatUnitTag } from "../utils/index.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import useGroups from "@/components/pages/Following/utils/useGroups.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import LanguageBadges from "./LanguageBadges.tsx";
import useCopied from "../utils/useCopied.ts";
import { useQuery } from "@tanstack/react-query";

import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { MetaFile } from "@/api/Torrents/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type SearchRowDetailsProps = {
	mode: Mode;
	hit: SearchHit;
	/** Names of every source that has this release, the one it came from first. */
	sources: ReadonlyArray<string>;
	parsed: ParsedRelease | null;
};

/** Longest file list shown; the rest is a count. */
const MAX_FILES = 300;

/** Kinds in the order the file summary names them. */
const KIND_ORDER: ReadonlyArray<FileKind> = ["video", "book", "image", "audio", "subtitles", "font", "text", "other"];

type Fact = { key: string; label: string; value: ReactNode };

type Folder = { path: string; files: Array<MetaFile & { name: string }>; bytes: number };

const naturally = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Files by the folder they sit in, top-level files first, then folders by name. */
function byFolder(files: ReadonlyArray<MetaFile>): Array<Folder> {
	const folders = new Map<string, Folder>();
	for (const file of files) {
		const path = file.path.replace(/\\/g, "/");
		const cut = path.lastIndexOf("/");
		const folderPath = cut < 0 ? "" : path.slice(0, cut);
		const folder = folders.get(folderPath) ?? { path: folderPath, files: [], bytes: 0 };
		folder.files.push({ ...file, name: path.slice(cut + 1) });
		folder.bytes += file.sizeBytes;
		folders.set(folderPath, folder);
	}
	const sorted = [...folders.values()].sort((a, b) => (a.path === "" ? -1 : b.path === "" ? 1 : naturally.compare(a.path, b.path)));
	for (const folder of sorted) folder.files.sort((a, b) => naturally.compare(a.name, b.name));
	return sorted;
}

/** Copies one value; the icon turns to a check for a moment. */
function CopyButton({ value, label, done }: { value: string; label: string; done: string }): ReactNode {
	// Hooks
	const [copied, copy] = useCopied();

	return (
		<button
			type="button"
			title={copied ? done : label}
			onClick={(): void => void copy(value)}
			aria-label={copied ? done : label}
			className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
		>
			{copied ? <CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" /> : <CopyIcon aria-hidden className="size-3.5" />}
			<span role="status" className="sr-only">
				{copied ? done : ""}
			</span>
		</button>
	);
}

/** Follows who made the release, or stops: what they bring out then shows on Following (F25). */
function FollowGroup({ name, mode }: { name: string; mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const { groups, follows, follow, unfollow } = useGroups(mode);

	// Constants
	const on = follows(name);
	const Glyph = on ? BellRingingIcon : BellIcon;
	if (!groups) return null;

	return (
		<button
			type="button"
			data-follow-group
			aria-pressed={on}
			title={t("following.groups.hint", { mode })}
			onClick={(): void => (on ? unfollow({ name }) : follow(name))}
			className={cn(
				FOCUS_RING,
				"inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13px] font-medium transition-colors hover:bg-foreground/5",
				on && "border-transparent bg-primary/12 text-primary hover:bg-primary/18",
			)}
		>
			<Glyph aria-hidden weight={on ? "fill" : "bold"} className="size-3.5" />
			{t(on ? "search.row.followingGroup" : "search.row.followGroup", { name })}
		</button>
	);
}

/** What the name was read as, one labelled cell per thing found. */
function useFacts(parsed: ParsedRelease | null, mode: Mode): Array<Fact> {
	// Hooks
	const t = useT();

	if (!parsed) return [];
	const facts: Array<Fact> = [];
	const add = (key: string, value: ReactNode | undefined | null): void => {
		if (value !== undefined && value !== null && value !== "") facts.push({ key, label: t(`search.row.spec.${key}`), value });
	};
	add("group", parsed.group);
	const unitKey = mode === "anime" ? "episodes" : parsed.chapters || parsed.isBatch ? "chapters" : "volumes";
	add(unitKey, parsed.isBatch ? t("search.row.spec.batch") : formatUnitTag(parsed, mode, t));
	add("resolution", parsed.resolution && (parsed.resolution.endsWith("p") ? parsed.resolution : `${parsed.resolution}p`));
	add("video", parsed.videoCodec);
	add("source", parsed.source);
	add("audio", parsed.audio);
	if (parsed.languages) add("languages", <LanguageBadges languages={parsed.languages} />);
	else add("subs", parsed.subsLang);
	add("version", parsed.version !== undefined && parsed.version > 1 ? `v${parsed.version}` : null);
	return facts;
}

/** Placeholder lines while peers send the list. */
function FileSkeleton(): ReactNode {
	return (
		<ul aria-hidden className="space-y-2.5 py-1">
			{[72, 58, 64, 46].map((width) => (
				<li key={width} className="flex items-center gap-3">
					<span className="size-4 rounded-[5px] bg-foreground/[0.07] motion-safe:animate-pulse" />
					<span className="h-2.5 rounded-full bg-foreground/[0.07] motion-safe:animate-pulse" style={{ width: `${width}%` }} />
					<span className="ml-auto h-2.5 w-12 rounded-full bg-foreground/[0.07] motion-safe:animate-pulse" />
				</li>
			))}
		</ul>
	);
}

function FileRow({ file, largest }: { file: MetaFile & { name: string }; largest: number }): ReactNode {
	// Constants
	const kind = fileKind(file.name);
	const Glyph = KIND_ICON[kind];
	const main = kind === "video" || kind === "book";
	const share = largest > 0 ? Math.max(0.03, file.sizeBytes / largest) : 0;

	return (
		<li className="grid grid-cols-[auto_minmax(0,1fr)_3.5rem_4.5rem] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-foreground/[0.035]">
			<Glyph aria-hidden weight={main ? "duotone" : "regular"} className={cn("size-4", main ? "text-primary" : "text-muted-foreground")} />
			<span title={file.name} className={cn("truncate text-[13px]", main ? "text-foreground" : "text-foreground/75")}>
				{file.name}
			</span>
			<span aria-hidden className="h-1 overflow-hidden rounded-full bg-foreground/6">
				<span className={cn("block h-full rounded-full", main ? "bg-primary/60" : "bg-foreground/25")} style={{ width: `${share * 100}%` }} />
			</span>
			<span className="text-right text-[12.5px] text-muted-foreground tabular-nums">{formatSizeBytes(file.sizeBytes)}</span>
		</li>
	);
}

function TorrentFileList({ hit }: { hit: SearchHit }): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const reduced = useReducedMotion();
	const query = useQuery(torrentFilesOptions(hit));
	// A list kept from an earlier opening is simply there; only one that arrives now fades in.
	const keptRef = useRef(query.isSuccess);

	// Constants
	const linked = fileLinks(hit).length > 0;
	const files = query.data ?? [];
	const folders = useMemo(() => byFolder((query.data ?? []).slice(0, MAX_FILES)), [query.data]);
	const largest = folders.reduce((max, folder) => Math.max(max, ...folder.files.map((file) => file.sizeBytes)), 0);
	const total = files.reduce((sum, file) => sum + file.sizeBytes, 0);
	const kinds = KIND_ORDER.map((kind) => ({ kind, count: files.filter((file) => fileKind(file.path) === kind).length })).filter((entry) => entry.count > 0);

	return (
		<section aria-label={t("search.row.files")} className="border-t border-border/60 px-5 pt-4 pb-3">
			<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
				<h4 className="text-[13px] font-medium text-foreground">{t("search.row.files")}</h4>
				{query.isSuccess && (
					<>
						<span className="text-[12.5px] text-muted-foreground tabular-nums">
							{t("search.row.filesSummary", { count: files.length, size: formatSizeBytes(total) })}
						</span>
						<span className="ml-auto flex items-center gap-3 text-[12.5px] text-muted-foreground tabular-nums">
							{kinds.map(({ kind, count }) => {
								const Glyph = KIND_ICON[kind];
								return (
									<span key={kind} title={t(`downloads.files.kind.${kind}`)} className="inline-flex items-center gap-1">
										<Glyph aria-hidden className="size-3.5" />
										<span className="sr-only">{t(`downloads.files.kind.${kind}`)}:</span>
										{intl.formatNumber(count)}
									</span>
								);
							})}
						</span>
					</>
				)}
			</div>

			{!linked && <p className="py-1 text-[12.5px] text-muted-foreground">{t("search.row.noMagnet")}</p>}
			{linked && query.isPending && (
				<div role="status">
					{/* A `.torrent` answers in seconds; peers can take a while, and the wait should say so. */}
					<p className="mb-2 text-[12.5px] text-muted-foreground">{t(hit.torrentUrl ? "search.row.filesLoading" : "search.row.asking")}</p>
					<FileSkeleton />
				</div>
			)}
			{query.isError && (
				<div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-[12.5px] text-muted-foreground">
					{t("search.row.filesError")}
					<button
						type="button"
						onClick={(): void => void query.refetch()}
						className="rounded-full px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						{t("search.row.retry")}
					</button>
				</div>
			)}
			{query.isSuccess && (
				<m.div
					initial={reduced || keptRef.current ? false : { opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ duration: 0.25, ease: MOTION_EASE_SMOOTH }}
					className="-mx-2 max-h-80 scrollbar-thin [scrollbar-color:var(--color-border)_transparent] overflow-y-auto overscroll-contain"
				>
					{folders.map((folder) => (
						<div key={folder.path || "/"} className="pb-1">
							{folder.path !== "" && <FolderHeader folder={folder} />}
							<ul className={cn(folder.path !== "" && "pl-5")}>
								{folder.files.map((file) => (
									<FileRow key={file.index} file={file} largest={largest} />
								))}
							</ul>
						</div>
					))}
					{files.length > MAX_FILES && (
						<p className="px-2 py-1.5 text-[12.5px] text-muted-foreground">{t("search.row.filesMore", { count: files.length - MAX_FILES })}</p>
					)}
				</m.div>
			)}
		</section>
	);
}

/** A folder's name, the parent folders dimmed, with what it holds. Stays at the top while its files scroll. */
function FolderHeader({ folder }: { folder: Folder }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const cut = folder.path.lastIndexOf("/") + 1;

	return (
		<p className="sticky top-0 z-10 flex items-center gap-2 bg-card px-2 pt-2 pb-1 text-[12.5px]">
			<FolderSimpleIcon aria-hidden weight="duotone" className="size-4 shrink-0 text-muted-foreground" />
			<span className="min-w-0 truncate font-medium text-foreground/90" title={folder.path}>
				{cut > 0 && <span className="font-normal text-muted-foreground">{folder.path.slice(0, cut).replace(/\//g, " / ")}</span>}
				{folder.path.slice(cut)}
			</span>
			<span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
				{t("search.row.filesSummary", { count: folder.files.length, size: formatSizeBytes(folder.bytes) })}
			</span>
		</p>
	);
}

/**
 * Expanded part of a search row: the raw name, what was read from it, where it lives, and the files behind the magnet.
 *
 * Trap: mount it only while the row is open. Mounting reads the file list, once per release for the session (`torrentFilesOptions`).
 *
 * @example
 * ```tsx
 * {expanded && <SearchRowDetails hit={hit} mode="anime" parsed={parsed} sources={["Feed A", "Feed B"]} />}
 * ```
 */
export default function SearchRowDetails({ hit, mode, parsed, sources }: SearchRowDetailsProps): ReactNode {
	// Hooks
	const t = useT();
	const facts = useFacts(parsed, mode);

	return (
		<div className="pt-1 pb-4">
			<div className="overflow-hidden rounded-[20px] border border-border/60 bg-card">
				<div className="flex flex-col gap-4 px-5 pt-4 pb-4">
					<div className="flex items-start gap-2">
						<p className="min-w-0 flex-1 pt-1 font-mono text-[13px] leading-relaxed break-all text-foreground select-text">{hit.title}</p>
						<CopyButton value={hit.title} label={t("search.row.copyName")} done={t("search.row.nameCopied")} />
					</div>

					{facts.length > 0 && (
						<dl className="flex flex-wrap gap-2">
							{facts.map((fact) => (
								<div key={fact.key} className="min-w-20 rounded-xl bg-foreground/4 px-3 py-2">
									<dt className="text-[11.5px] text-muted-foreground">{fact.label}</dt>
									<dd className="mt-0.5 text-[13px] font-medium text-foreground">{fact.value}</dd>
								</div>
							))}
						</dl>
					)}

					<dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px]">
						<div className="flex items-center gap-2">
							<dt className="text-muted-foreground">{t("search.row.sources")}</dt>
							<dd className="flex flex-wrap items-center gap-1.5">
								{sources.map((name) => (
									<span key={name} className="inline-flex items-center gap-1.5 rounded-full bg-foreground/5 py-0.5 pr-2 pl-0.5 text-foreground/85">
										<span aria-hidden className="grid size-4.5 place-items-center rounded-full bg-primary/15 font-heading text-[8.5px] font-bold text-primary">
											{sourceMonogram(name)}
										</span>
										{name}
									</span>
								))}
							</dd>
						</div>
						{hit.infohash && (
							<div className="flex min-w-0 items-center gap-1">
								<dt className="mr-1 text-muted-foreground">{t("search.row.infohash")}</dt>
								<dd className="truncate font-mono text-[12px] text-foreground/80 select-text">{hit.infohash}</dd>
								<CopyButton value={hit.infohash} label={t("search.row.copyHash")} done={t("search.row.hashCopied")} />
							</div>
						)}
					</dl>
					{parsed?.group && (
						<div>
							<FollowGroup name={parsed.group} mode={mode} />
						</div>
					)}
				</div>

				<TorrentFileList hit={hit} />
			</div>
		</div>
	);
}
