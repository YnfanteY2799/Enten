import { seriesMatchOptions, type SeriesCard } from "@/api/Search/index.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { folderOf, type UnsortedGroup } from "../utils/unsorted.ts";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useState, type ReactNode, type SubmitEvent } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";

import type { Mode } from "@/types/common.ts";

type UnsortedGroupCardProps = {
	mode: Mode;
	group: UnsortedGroup;
	/** A pick is being saved. */
	busy: boolean;
	onPick: (group: UnsortedGroup, series: SeriesCard) => void;
};

/** File names shown before the rest are counted. */
const MOST_NAMES = 3;

/**
 * Files that call their series the same, what AniList thinks it is, and a search for when none of those is it.
 *
 * @example
 * ```tsx
 * <UnsortedGroupCard mode="anime" group={group} busy={false} onPick={pick} />
 * ```
 */
export default function UnsortedGroupCard({ mode, group, busy, onPick }: UnsortedGroupCardProps): ReactNode {
	// State
	const [text, setText] = useState<string>("");
	const [asked, setAsked] = useState<string>("");

	// Hooks
	const t = useT();
	const { data: found, isFetching, isError } = useQuery(seriesMatchOptions(mode, asked));

	// Constants
	const { title, season, files } = group;
	const candidates = asked === "" ? group.candidates : (found?.candidates ?? []);
	// A name nothing could be read from is the title already.
	const named = files.length === 1 && files[0]?.file.name === title;
	const nothing = asked !== "" && !isFetching && candidates.length === 0;

	// Functions
	function onSubmit(event: SubmitEvent<HTMLFormElement>): void {
		event.preventDefault();
		setAsked(text.trim());
	}

	return (
		<li data-unsorted={group.key} className="rounded-[18px] border border-border/70 bg-card/60 p-4">
			<h3 className="text-[15px] font-semibold text-balance">{season !== null && season > 1 ? t("library.unsorted.season", { title, n: season }) : title}</h3>
			{!named && (
				<ul className="m-0 mt-1 list-none p-0 text-[12.5px] text-muted-foreground">
					{files.slice(0, MOST_NAMES).map(({ file }) => (
						<li key={file.id} title={file.path} className="truncate">
							{folderOf(file.path)} / {file.name}
						</li>
					))}
					{files.length > MOST_NAMES && <li>{t("library.unsorted.more", { count: files.length - MOST_NAMES })}</li>}
				</ul>
			)}
			{candidates.length > 0 && (
				<ul
					aria-label={t("library.unsorted.candidates", { name: title })}
					className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2 p-0"
				>
					{candidates.map(({ series }) => (
						<li key={series.anilistId}>
							<button
								type="button"
								disabled={busy}
								onClick={(): void => onPick(group, series)}
								className={cn(
									FOCUS_RING,
									"flex w-full items-center gap-3 rounded-2xl border border-border/70 bg-card p-2 pr-3 text-left transition-colors hover:border-primary/60 disabled:opacity-60",
								)}
							>
								{series.cover ? (
									<img
										src={series.cover}
										alt=""
										loading="lazy"
										decoding="async"
										referrerPolicy="no-referrer"
										className="h-16 w-11 shrink-0 rounded-[9px] object-cover"
									/>
								) : (
									<span aria-hidden className="h-16 w-11 shrink-0 rounded-[9px] bg-primary/15" />
								)}
								<span className="min-w-0">
									<span className="line-clamp-2 text-[13.5px] leading-snug font-medium">{series.title}</span>
									<span className="block truncate text-[12.5px] text-muted-foreground">
										{[series.year, series.format && t("library.format", { format: series.format })].filter(Boolean).join(" · ")}
									</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
			<p role="status" className="mt-2 text-[13px] text-muted-foreground empty:hidden">
				{isFetching ? t("library.unsorted.asking") : isError ? t("library.unsorted.askFailed") : nothing ? t("library.unsorted.none") : ""}
			</p>
			<form onSubmit={onSubmit} className="mt-3 flex gap-2">
				<input
					type="search"
					value={text}
					onChange={(event): void => setText(event.target.value)}
					placeholder={t("library.unsorted.search")}
					aria-label={t("library.unsorted.searchFor", { name: title })}
					className={cn(FIELD_CLASS, "h-9 min-w-0 flex-1")}
				/>
				<button
					type="submit"
					disabled={text.trim() === "" || isFetching}
					aria-label={t("library.unsorted.ask")}
					className={cn(
						FOCUS_RING,
						"grid size-9 shrink-0 place-items-center rounded-full bg-foreground/8 transition-colors hover:bg-foreground/15 disabled:opacity-50",
					)}
				>
					<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4" />
				</button>
			</form>
		</li>
	);
}
