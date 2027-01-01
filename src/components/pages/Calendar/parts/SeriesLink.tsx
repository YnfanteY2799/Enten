import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type SeriesLinkProps = {
	series: SeriesCard;
	/** Opens one that has no row here yet. */
	onOpen: (series: SeriesCard) => void;
	opening: string | null;
	className?: string;
	children: ReactNode;
};

/**
 * The way to the page of a series, also for one that only its tracker knows yet.
 *
 * @example
 * ```tsx
 * <SeriesLink series={series} onOpen={open} opening={opening}>{series.title}</SeriesLink>
 * ```
 */
export default function SeriesLink({ series, onOpen, opening, className, children }: SeriesLinkProps): ReactNode {
	const classes = cn(FOCUS_RING, "block text-left", className);

	if (series.seriesId !== null) {
		return (
			<Link to={seriesPath(series.seriesId)} title={series.title} className={classes}>
				{children}
			</Link>
		);
	}
	return (
		<button
			type="button"
			title={series.title}
			onClick={(): void => onOpen(series)}
			aria-busy={opening === seriesKey(series)}
			className={cn(classes, "cursor-pointer aria-busy:opacity-60")}
		>
			{children}
		</button>
	);
}
