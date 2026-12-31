import { seriesMatchOptions, type SeriesCandidate, type SeriesCard } from "@/api/Search/index.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useState, type ReactNode, type SubmitEvent } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";

import type { Mode } from "@/types/common.ts";

type SeriesPicksProps = {
	mode: Mode;
	/** What the files call their series. */
	title: string;
	/** What the main tracker said about that name, before anything else is searched. */
	candidates: ReadonlyArray<SeriesCandidate>;
	/** Asked right away, and left in the field to be corrected. Nothing by default. */
	start?: string;
	/** A pick is being saved. */
	busy: boolean;
	onPick: (series: SeriesCard) => void;
};

/**
 * The series some files could be, and a search for when it is none of those.
 *
 * @example
 * ```tsx
 * <SeriesPicks mode="anime" title="Frieren" candidates={candidates} busy={false} onPick={pick} />
 * ```
 */
export default function SeriesPicks({ mode, title, candidates, start = "", busy, onPick }: SeriesPicksProps): ReactNode {
	// State
	const [text, setText] = useState<string>(start);
	const [asked, setAsked] = useState<string>(start);

	// Hooks
	const t = useT();
	const { data: found, isFetching, isError } = useQuery(seriesMatchOptions(mode, asked));

	// Constants
	const offered = asked === "" ? candidates : (found?.candidates ?? []);
	const nothing = asked !== "" && !isFetching && offered.length === 0;

	// Functions
	function onSubmit(event: SubmitEvent<HTMLFormElement>): void {
		event.preventDefault();
		setAsked(text.trim());
	}

	return (
		<>
			{offered.length > 0 && (
				<ul
					aria-label={t("library.unsorted.candidates", { name: title })}
					className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2 p-0"
				>
					{offered.map(({ series }) => (
						<li key={seriesKey(series)}>
							<button
								type="button"
								disabled={busy}
								onClick={(): void => onPick(series)}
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
		</>
	);
}
