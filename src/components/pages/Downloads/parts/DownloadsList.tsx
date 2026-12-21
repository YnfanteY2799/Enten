import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import QueueLine from "./QueueLine.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import DownloadsEmpty from "./DownloadsEmpty.tsx";
import { liveState } from "../utils/index.ts";
import DownloadsRow from "./DownloadsRow.tsx";
import SeriesSection from "./SeriesSection.tsx";

import type { DownloadsQueue } from "../utils/useDownloadsQueue.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";
import type { DownloadsTab } from "../utils/index.ts";
import type { Torrent } from "@/api/Torrents/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type DownloadsListProps = {
	tab: DownloadsTab;
	mode: Mode;
	queue: DownloadsQueue;
	selectedId: number | null;
	busyId: number | null;
	commands: RowCommands;
	/** Series whose rows are folded away, by section key. */
	closed: ReadonlySet<string>;
	onClosedChange: (key: string, closed: boolean) => void;
	onAdd: () => void;
};

type SplitRows = { before: Array<Torrent>; line: Array<Torrent>; after: Array<Torrent> };

/** A section cut where its queued rows start and end. Only those can move, and they always sit together. */
function splitAtLine(rows: ReadonlyArray<Torrent>, isQueued: (torrent: Torrent) => boolean): SplitRows {
	const start = rows.findIndex(isQueued);
	if (start < 0) return { before: [...rows], line: [], after: [] };
	const line = rows.filter(isQueued);
	return { line, before: rows.slice(0, start), after: rows.slice(start + line.length) };
}

/**
 * The rows of the open tab, under a heading for each series when they are grouped, or a kaomoji when there are none.
 *
 * @example
 * ```tsx
 * <DownloadsList tab="all" mode="anime" queue={queue} selectedId={null} busyId={null} commands={commands} … />
 * ```
 */
export default function DownloadsList(props: DownloadsListProps): ReactNode {
	// Props
	const { tab, mode, queue, selectedId, busyId, commands, closed, onClosedChange, onAdd } = props;

	// Hooks
	const t = useT();

	if (!queue.ready) return null;
	if (queue.loadFailed) return <FormError className="py-10 text-center">{t("downloads.error.list")}</FormError>;
	if (queue.items.length === 0) return <DownloadsEmpty tab={tab} mode={mode} onAdd={onAdd} />;

	// Constants
	const blocks = queue.sections.map(({ key, series, rows }) => ({ key, series, rows, split: splitAtLine(rows, isQueued) }));

	// Functions
	function isQueued(torrent: Torrent): boolean {
		return liveState(torrent, queue.stats[torrent.id]) === "queued";
	}

	function renderRow(torrent: Torrent, inSeries: boolean, handle: ReactNode): ReactNode {
		const { id } = torrent;
		return (
			<DownloadsRow
				torrent={torrent}
				inSeries={inSeries}
				busy={busyId === id}
				stats={queue.stats[id]}
				ahead={queue.ahead[id]}
				commands={commands}
				selected={selectedId === id}
				name={queue.names[torrent.name]}
				badge={queue.badges[id] ?? "unchecked"}
				handle={handle}
			/>
		);
	}

	function renderStill(rows: ReadonlyArray<Torrent>, inSeries: boolean): ReactNode {
		if (rows.length === 0) return null;
		return (
			<ul className="m-0 list-none p-0">
				{rows.map((torrent) => (
					<li key={torrent.id}>{renderRow(torrent, inSeries, null)}</li>
				))}
			</ul>
		);
	}

	function renderSplit({ before, line, after }: SplitRows, inSeries: boolean): ReactNode {
		return (
			<>
				{renderStill(before, inSeries)}
				{line.length > 1 ? (
					<QueueLine rows={line} onMove={commands.move} renderRow={(torrent, handle) => renderRow(torrent, inSeries, handle)} />
				) : (
					renderStill(line, inSeries)
				)}
				{renderStill(after, inSeries)}
			</>
		);
	}

	return (
		<Tooltip.Provider delay={300} side="top" sideOffset={8} preset="snappy">
			<div className="@container flex flex-col gap-2.5">
				{blocks.map(({ key, series, rows, split }) =>
					series === null ? (
						<div key={key} className="px-2">
							{renderSplit(split, false)}
						</div>
					) : (
						<SeriesSection
							key={key}
							rows={rows}
							series={series}
							stats={queue.stats}
							commands={commands}
							busy={busyId !== null}
							open={!closed.has(key)}
							onOpenChange={(open): void => onClosedChange(key, !open)}
						>
							{renderSplit(split, true)}
						</SeriesSection>
					),
				)}
			</div>
		</Tooltip.Provider>
	);
}
