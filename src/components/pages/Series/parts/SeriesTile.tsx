import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesCover from "./SeriesCover.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type SeriesTileProps = {
	series: SeriesCard;
	/** Under the title. */
	line: string;
	/** The one of its row that Tab lands on. */
	stop: boolean;
	onStop: () => void;
	/** It is being opened. */
	busy: boolean;
	onOpen: () => void;
	/** Over the cover or under the line, and not part of the link. */
	children?: ReactNode;
};

/**
 * Another series in a row at the foot of the page: its cover, its name and a line.
 *
 * @example
 * ```tsx
 * <SeriesTile series={series} line="Sequel · 2025" stop={index === keys.stop} onStop={…} busy={false} onOpen={…} />
 * ```
 */
export default function SeriesTile({ series, line, stop, onStop, busy, onOpen, children }: SeriesTileProps): ReactNode {
	return (
		<li className="group/tile relative min-w-0">
			<button
				type="button"
				data-shelf-link
				aria-busy={busy}
				onClick={onOpen}
				onFocus={onStop}
				tabIndex={stop ? 0 : -1}
				className={cn(FOCUS_RING, "group/rel block w-full rounded-[16px] text-left")}
			>
				<SeriesCover
					series={series}
					className={cn(
						"aspect-2/3 w-full rounded-[16px] shadow-none transition-[translate,opacity] duration-200 ease-out group-hover/tile:-translate-y-1 group-focus-visible/rel:-translate-y-1 motion-reduce:transition-none",
						busy && "opacity-60",
					)}
				/>
				<span title={series.title} className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold">
					{series.title}
				</span>
				<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{line}</span>
			</button>
			{children}
		</li>
	);
}
