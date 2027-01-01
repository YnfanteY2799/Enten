import { errorText, heldFile, isHeld, liveState, progressOf } from "../utils/index.ts";
import { RowContextMenu, RowMenuButton } from "./RowMenu.tsx";
import { cn, formatSizeBytes, formatSpeed } from "@/utils/functions/helpers.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import DitherProgress from "./DitherProgress.tsx";
import { sentWords } from "@/utils/functions/sentWords.ts";
import { rowCopy } from "../utils/rowCopy.ts";
import RowActions from "./RowActions.tsx";
import useCanWatch from "../utils/useCanWatch.ts";
import { useTorrentStats } from "../utils/liveStats.ts";
import SeriesTile from "./SeriesTile.tsx";
import RowChips from "./RowChips.tsx";

import type { Torrent, TorrentState, TorrentStats } from "@/api/Torrents/index.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";
import { fullTitle, type ReleaseName } from "../utils/queueOrder.ts";
import type { InkMotion } from "../utils/ditherLine.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { SafetyBadge } from "@/types/common.ts";
import { memo, type ReactNode } from "react";

type DownloadsRowProps = {
	torrent: Torrent;
	/** `undefined` while the release name is being read. */
	name: ReleaseName | undefined;
	badge: SafetyBadge;
	/** Torrents that start before this one, while it is queued. */
	ahead: number | undefined;
	/** Under a series heading: the name is already there, so the row is a short one with a low picture. */
	inSeries: boolean;
	selected: boolean;
	busy: boolean;
	/** Drag handle, for a row that can move. */
	handle?: ReactNode;
	commands: RowCommands;
};

const INK_MOTION: Partial<Record<TorrentState, InkMotion>> = { downloading: "flow", metadata: "scan", scanning: "scan" };

function statsLine(torrent: Torrent, state: TorrentState, stats: TorrentStats | undefined, { t, locale }: Pick<IntlState, "t" | "locale">): Array<string> {
	const { total, done, fraction } = progressOf(torrent, stats);
	const size = formatSizeBytes(total);
	const peers = t("downloads.row.peers", { count: stats?.peers ?? 0 });
	const sent = sentWords(torrent, stats, locale, t);
	const amount = fraction > 0 && fraction < 1 ? t("downloads.row.ofTotal", { done: formatSizeBytes(done), total: size }) : size;

	if (state === "metadata") return [peers];
	if (state === "downloading") return [amount, formatSpeed(stats?.downloadBps ?? 0), peers];
	if (state === "seeding") return sent ? [size, peers, sent] : [size, peers];
	// The sentence says why it is held. For the rest, why comes after what it means.
	if (isHeld(torrent, state)) return [size, heldFile(torrent.error ?? "")].filter(Boolean);
	if (state === "error" && torrent.error) return [size, errorText(torrent.error, t)];
	// Of one that is still arriving, only the detail sheet says it.
	return sent && fraction >= 1 ? [amount, sent] : [amount];
}

/** The line of ink, while not all of it is here. A queued one that has nothing yet gets none. */
function RowInk({ torrent, stats, state, label }: { torrent: Torrent; stats: TorrentStats | undefined; state: TorrentState; label: string }): ReactNode {
	// Constants
	const { fraction } = progressOf(torrent, stats);
	const motion = INK_MOTION[state] ?? "still";
	const isShown = motion === "scan" || (fraction < 1 && !isHeld(torrent, state) && (motion === "flow" || fraction > 0));

	if (!isShown) return null;

	return (
		<DitherProgress
			label={label}
			motion={motion}
			rows={motion === "still" ? 5 : 8}
			fraction={state === "metadata" ? null : fraction}
			className={cn("my-0.5", motion === "still" ? "text-muted-foreground" : "text-primary")}
		/>
	);
}

/** The numbers under it. In a series the waiting rows are one line of text and nothing else, so twelve episodes still fit on the screen. */
function RowStats({
	torrent,
	stats,
	state,
	inSeries,
}: Pick<DownloadsRowProps, "torrent" | "inSeries"> & { stats: TorrentStats | undefined; state: TorrentState }): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Constants
	const isShared = state === "seeding" || (state === "paused" && torrent.completedAt !== null);

	if (inSeries && INK_MOTION[state] === undefined && !isShared && state !== "error") return null;

	return <p className="text-[12.5px] leading-snug text-muted-foreground tabular-nums">{statsLine(torrent, state, stats, { t, locale }).join(" · ")}</p>;
}

/** The end of a row: one number to look at, and what it means. */
function RowFigure({ figure, status, state }: { figure: string | null; status: string; state: TorrentState }): ReactNode {
	// Constants
	const Glyph = state === "completed" ? CheckCircleIcon : state === "error" ? WarningCircleIcon : null;

	return (
		// One width for every state, so the lines of ink end at the same place and can be compared.
		<div className="flex w-32 shrink-0 flex-col items-end gap-1 text-end tabular-nums @max-[36rem]:w-auto @max-[36rem]:min-w-12">
			{figure !== null && (
				<span
					className={cn(
						"font-heading text-[23px] leading-none font-bold tracking-tight",
						state === "seeding" && "text-[17px] text-emerald-700 dark:text-emerald-400",
						(state === "queued" || state === "paused") && "text-foreground/55",
					)}
				>
					{state === "seeding" && <span aria-hidden>↑ </span>}
					{figure}
				</span>
			)}
			{Glyph && (
				<Glyph aria-hidden weight="fill" className={cn("size-5.5", state === "completed" ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")} />
			)}
			<span className="text-[12.5px] leading-tight font-medium text-foreground/70 @max-[36rem]:sr-only">{status}</span>
		</div>
	);
}

/**
 * One download: what it is, what is happening in one sentence, and a line of dithered ink while it is not all here.
 *
 * Trap: the title button covers the whole row with its `::after`, so anything else that takes a click needs `relative z-10`.
 *
 * Trap: it reads its own live numbers, and they are not a prop: the engine's report of every second then draws this row and not the list.
 *
 * Trap: `memo`. A list can hold hundreds, and the page is drawn again for a selection, a sheet or a state. Everything a row is given
 * has to stay the same object while nothing changes: `commands` does (`useSteadyCalls`), a `handle` does not, so only rows that can move pay.
 *
 * @example
 * ```tsx
 * <DownloadsRow torrent={row} name={{ series: "Dandadan", unit: "E19" }} badge="clean" ahead={undefined} commands={commands} … />
 * ```
 */
function DownloadsRow(props: DownloadsRowProps): ReactNode {
	// Props
	const { torrent, name, badge, ahead, inSeries, selected, busy, handle, commands } = props;

	// Hooks
	const { t, locale } = useIntl();
	const stats = useTorrentStats(torrent.id);
	const canWatch = useCanWatch();

	// Constants
	const { id } = torrent;
	const state = liveState(torrent, stats);
	const fullName = fullTitle(name, torrent.name);
	const { sentence, figure, status } = rowCopy({ torrent, stats, ahead, locale, t });
	const opens = stats?.watchable === true ? canWatch(torrent, state) : null;

	return (
		<RowContextMenu
			torrent={torrent}
			state={state}
			ahead={ahead}
			commands={commands}
			row={
				<div
					data-state={state}
					data-selected={selected || undefined}
					className={cn(
						"group/row relative flex items-center gap-4 rounded-2xl px-2.5 transition-colors hover:bg-foreground/3 data-popup-open:bg-foreground/5",
						"has-[[data-row-open]:focus-visible]:outline-2 has-[[data-row-open]:focus-visible]:-outline-offset-2 has-[[data-row-open]:focus-visible]:outline-ring",
						inSeries ? "min-h-14 py-2.5" : "py-3.5",
						selected && "bg-primary/6 hover:bg-primary/8",
					)}
				/>
			}
		>
			{/* In the margin, so the pictures of all rows stand in one column whether they can move or not. */}
			{handle && <span className="absolute inset-y-0 -left-2 grid w-5 place-items-center">{handle}</span>}
			<SeriesTile id={`torrent-${id}`} size={inSeries ? "wide" : "md"} />
			<div className="flex min-w-0 flex-1 flex-col gap-1.5">
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					<button
						type="button"
						data-row-open
						title={torrent.name}
						onClick={(): void => commands.open(id)}
						onFocus={(): void => commands.select(id)}
						className="max-w-full min-w-0 truncate text-left font-heading text-[17.5px] leading-snug font-bold tracking-tight text-foreground outline-none after:absolute after:inset-0 after:rounded-2xl"
					>
						{inSeries ? (name?.unit ?? torrent.name) : fullName}
					</button>
					<RowChips torrent={torrent} badge={badge} upNext={ahead === 0} opens={opens} onWatch={(as): void => commands.watchNow(id, as)} />
					{inSeries && <p className="min-w-0 truncate text-[13px] text-foreground/75">{sentence}</p>}
				</div>
				{!inSeries && <p className="text-[13.5px] leading-snug text-foreground/85">{sentence}</p>}
				<RowInk torrent={torrent} stats={stats} state={state} label={fullName} />
				<RowStats torrent={torrent} stats={stats} state={state} inSeries={inSeries} />
			</div>
			<RowFigure figure={figure} status={status} state={state} />
			<RowActions torrent={torrent} state={state} name={fullName} busy={busy} commands={commands}>
				<RowMenuButton torrent={torrent} state={state} name={fullName} ahead={ahead} busy={busy} commands={commands} />
			</RowActions>
		</RowContextMenu>
	);
}

export default memo(DownloadsRow);
