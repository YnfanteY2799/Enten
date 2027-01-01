import { CaretDownIcon, PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { summarizeRows } from "../utils/queueOrder.ts";
import { useStatsOf } from "../utils/liveStats.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import DitherProgress from "./DitherProgress.tsx";
import RoundButton from "./RoundButton.tsx";
import SeriesTile from "./SeriesTile.tsx";
import { useId, type ReactNode } from "react";

import type { Torrent } from "@/api/Torrents/index.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";

type SeriesSectionProps = {
	series: string;
	rows: ReadonlyArray<Torrent>;
	open: boolean;
	busy: boolean;
	commands: RowCommands;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
};

/**
 * One series with its downloads under it: how much of it is here, and one button to pause or resume all of it.
 *
 * Trap: closed, its rows are unmounted, so the keys J and K skip them.
 *
 * @example
 * ```tsx
 * <SeriesSection open series="Dandadan" rows={rows} busy={false} commands={commands} onOpenChange={setOpen}>{list}</SeriesSection>
 * ```
 */
export default function SeriesSection({ series, rows, open, busy, commands, onOpenChange, children }: SeriesSectionProps): ReactNode {
	// Hooks
	const t = useT();
	const listId = useId();
	const stats = useStatsOf(rows);

	// Constants
	const { totalBytes, fraction, moving, pausable, resumable } = summarizeRows(rows, stats);
	const pauses = pausable.length > 0;
	const label = t(pauses ? "downloads.group.pause" : "downloads.group.resume");
	const Glyph = pauses ? PauseIcon : PlayIcon;

	return (
		<section aria-label={series} className="rounded-3xl border border-border/60 bg-card/45 p-2">
			<header className="relative flex items-center gap-4 rounded-2xl px-2.5 py-2 transition-colors hover:bg-foreground/3">
				<SeriesTile id={`series-${series}`} />
				<div className="flex min-w-0 flex-1 flex-col gap-1.5">
					<h3 className="min-w-0">
						<button
							type="button"
							aria-expanded={open}
							aria-controls={listId}
							onClick={(): void => onOpenChange(!open)}
							className={cn(FOCUS_RING, "flex max-w-full items-center gap-2 rounded-lg text-left after:absolute after:inset-0 after:rounded-2xl")}
						>
							<span className="truncate font-heading text-[20px] leading-snug font-bold tracking-tight">{series}</span>
							<CaretDownIcon aria-hidden weight="bold" className={cn("size-3.5 shrink-0 text-foreground/50 transition-transform", !open && "-rotate-90")} />
						</button>
					</h3>
					{fraction < 1 && (
						<DitherProgress
							rows={open ? 3 : 8}
							fraction={fraction}
							motion={moving ? "flow" : "still"}
							label={t("downloads.group.progress", { name: series })}
							className={moving ? "text-primary" : "text-muted-foreground"}
						/>
					)}
					<p className="text-[12.5px] text-muted-foreground tabular-nums">
						{t("downloads.group.count", { count: rows.length })} · {formatSizeBytes(totalBytes)}
					</p>
				</div>
				<p className="w-32 shrink-0 text-end font-heading text-[23px] leading-none font-bold tracking-tight tabular-nums @max-[36rem]:w-12">
					{Math.floor(fraction * 100)}%
				</p>
				{/* As wide as the two buttons of a row, so every number stands in one column. */}
				<div className="relative z-10 flex w-19 shrink-0">
					{(pauses || resumable.length > 0) && (
						<RoundButton
							icon={Glyph}
							busy={busy}
							name={series}
							label={label}
							onClick={(): void => (pauses ? commands.pauseMany(pausable) : commands.resumeMany(resumable))}
						/>
					)}
				</div>
			</header>
			<div id={listId}>{open && children}</div>
		</section>
	);
}
