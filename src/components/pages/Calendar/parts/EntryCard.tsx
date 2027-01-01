import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesLink from "./SeriesLink.tsx";
import FollowMark from "./FollowMark.tsx";

import type { FollowFrom } from "../utils/useFollowFrom.ts";
import type { NextOut } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

export type EntryActions = { follow: FollowFrom; onOpen: (series: SeriesCard) => void; opening: string | null };

type EntryCardProps = EntryActions & {
	series: SeriesCard;
	next: NextOut | null;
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
 * A cover with its hour, its title and a line under it, and *Follow* on it.
 *
 * @example
 * ```tsx
 * <EntryCard series={series} next={next} followed={false} corner="23:00" line="E29/48" follow={follow} onOpen={open} opening={null} />
 * ```
 */
export default function EntryCard({ series, next, followed, corner, about = false, line, past = false, follow, onOpen, opening }: EntryCardProps): ReactNode {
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
			<FollowMark
				series={series}
				followed={followed}
				opening={follow.opening}
				className="absolute top-1.5 right-1.5"
				onClick={(): void => follow.edit(series, next)}
			/>
		</article>
	);
}
