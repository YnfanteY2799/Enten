import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import UnitPicture from "./UnitPicture.tsx";
import UnitBadge from "./UnitBadge.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * The picture of an episode card: its number, where it stands, and how far you are in it.
 *
 * @example
 * ```tsx
 * <EpisodePicture page={page} unit={unit} current={false} />
 * ```
 */
export default function EpisodePicture({ page, unit, current }: { page: SeriesPageModel; unit: Unit; current: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { series, mode } = page.detail;
	const { id, state, number, progress } = unit;
	const follows = page.next?.id === id && state !== "in_progress" && state !== "downloading";

	return (
		<span
			style={{ backgroundColor: series.coverColor ? `color-mix(in oklab, ${series.coverColor} 26%, black)` : undefined }}
			className={cn(
				"relative isolate block aspect-video overflow-hidden rounded-[18px] bg-black ring-1 ring-foreground/12 transition-shadow duration-300",
				"in-focus-visible:outline-offset-[var(--enten-focus-offset)] in-focus-visible:outline-[length:var(--enten-focus-width)] in-focus-visible:outline-sidebar-ring in-focus-visible:outline-solid",
				current ? "ring-[3px] ring-primary" : "group-hover/ep:ring-foreground/40",
			)}
		>
			<UnitPicture
				page={page}
				unit={unit}
				className="transition-[scale,translate] duration-500 ease-out group-hover/ep:translate-x-[calc(var(--lean-x)*7px)] group-hover/ep:translate-y-[calc(var(--lean-y)*5px)] group-hover/ep:scale-106 motion-reduce:transition-none"
			/>
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/80 via-black/15 via-55% to-black/25" />
			<span className="absolute top-2.5 right-2.5">
				{follows ? (
					<span className="inline-flex h-6 items-center rounded-full bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground">
						{t("series.state.next")}
					</span>
				) : (
					state !== "watched" && <UnitBadge onArt unit={unit} mode={mode} />
				)}
			</span>
			<span aria-hidden className="absolute bottom-2 left-3 font-heading text-[30px] leading-none font-bold text-white tabular-nums">
				{number}
			</span>
			{progress && progress.fraction > 0 && !progress.completed && (
				<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
					<span className="block size-full origin-left bg-primary" style={{ transform: `scaleX(${String(progress.fraction)})` }} />
				</span>
			)}
		</span>
	);
}
