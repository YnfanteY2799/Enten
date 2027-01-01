import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesLink from "./SeriesLink.tsx";
import EntryTools, { type EntryWork } from "./EntryTools.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

export type EntryActions = EntryWork & { onOpen: (series: SeriesCard) => void; opening: string | null };

type EntryCardProps = EntryActions & {
	series: SeriesCard;
	/** `null`: a series of the season. */
	item: CalendarItem | null;
	followed: boolean;
	/** On the picture: the hour. */
	corner: string | null;
	/** That hour is only worked out. */
	about?: boolean;
	line: ReactNode;
	/** It is over. */
	past?: boolean;
};

/**
 * A cover with its hour, its title and a line under it, and its buttons on the picture.
 *
 * @example
 * ```tsx
 * <EntryCard {...actions} series={item.series} item={item} followed={item.followed} corner="23:00" line="E29/48" />
 * ```
 */
export default function EntryCard(props: EntryCardProps): ReactNode {
	// Props
	const { series, item, followed, corner, about = false, line, past = false, onOpen, opening, ...work } = props;

	// Hooks
	const t = useT();

	return (
		<article data-entry={series.title} className="relative min-w-0">
			<SeriesLink series={series} onOpen={onOpen} opening={opening} className="group/entry w-full rounded-[16px]">
				<span className="relative block overflow-hidden rounded-[16px] ring-1 ring-foreground/10">
					<ShelfPicture
						item={series}
						className={cn(
							"aspect-2/3 w-full transition-[transform,opacity] duration-500 ease-out group-hover/entry:scale-[1.03] motion-reduce:transition-none",
							past && "opacity-75",
						)}
					/>
					{corner !== null && (
						<span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-card/92 px-1.5 py-1 text-[12px] leading-none font-semibold text-foreground tabular-nums">
							{about && (
								<>
									<span aria-hidden>~</span>
									<span className="sr-only">{t("time.notExact")} </span>
								</>
							)}
							{corner}
						</span>
					)}
				</span>
				<span className="mt-2 line-clamp-2 text-[13.5px] leading-snug font-semibold group-hover/entry:underline group-hover/entry:underline-offset-4">
					{series.title}
				</span>
				<span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-foreground/75 tabular-nums">{line}</span>
			</SeriesLink>
			<EntryTools
				{...work}
				series={series}
				item={item}
				followed={followed}
				className="pointer-events-none absolute inset-x-1.5 top-1.5 *:pointer-events-auto"
			/>
		</article>
	);
}
