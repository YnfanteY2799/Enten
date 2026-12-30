import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import DownloadDetailFile from "./DownloadDetailFile.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { fileBadge, isHeld, liveState, progressOf } from "../utils/index.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import useCanWatch from "../utils/useCanWatch.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { MetaFile, Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { SafetyReport } from "@/api/Safety/index.ts";
import type { ReactNode } from "react";

type DetailFilesProps = {
	torrent: Torrent;
	stats: TorrentStats | undefined;
	report: SafetyReport | null;
	busy: boolean;
	/** File indexes to download from now on. */
	onSelect: (indexes: Array<number>) => void;
	onWatch: (index: number) => void;
};

/** Bytes of one file that are here, or `null` when only the engine could say and it is not running. */
function doneBytes(file: MetaFile, torrent: Torrent, stats: TorrentStats | undefined): number | null {
	const live = stats?.fileProgress[file.index];
	if (live !== undefined) return live;
	if (!file.selected) return 0;
	if (torrent.completedAt !== null) return file.sizeBytes;
	return torrent.files.length === 1 ? torrent.doneBytes : null;
}

/**
 * The files inside, which of them to download, and what the Safety Check said about each.
 *
 * Trap: the last selected file cannot be unticked. With nothing left to fetch the engine would call the download finished.
 *
 * @example
 * ```tsx
 * <DetailFiles torrent={torrent} stats={stats} report={report} busy={false} onSelect={setFiles} onWatch={watch} />
 * ```
 */
export default function DetailFiles({ torrent, stats, report, busy, onSelect, onWatch }: DetailFilesProps): ReactNode {
	// Hooks
	const t = useT();
	const canWatch = useCanWatch();

	// Constants
	const { files } = torrent;
	const selected = files.filter((file) => file.selected);
	const isBlocked = (file: MetaFile): boolean => report?.files.find((row) => row.index === file.index)?.decision === "block";
	const allowed = files.filter((file) => !isBlocked(file));
	const main = files.reduce<MetaFile | undefined>((best, file) => (best && best.sizeBytes >= file.sizeBytes ? best : file), undefined);
	const state = liveState(torrent, stats);
	const videos = files.filter((file) => canWatch(torrent, state, file)).length;
	const settled = progressOf(torrent, stats).fraction >= 1 || torrent.completedAt !== null || isHeld(torrent, state);

	return (
		<div className="flex flex-col gap-3">
			<div className="flex min-h-8 items-center justify-between gap-3">
				<p className="text-[13px] text-foreground/80 tabular-nums">
					{t("downloads.files.selected", { n: selected.length, total: files.length })} ·{" "}
					{formatSizeBytes(selected.reduce((sum, file) => sum + file.sizeBytes, 0))}
				</p>
				{!settled && selected.length < allowed.length && (
					<Button
						size="sm"
						type="button"
						variant="outline"
						disabled={busy}
						className="rounded-full px-3.5 text-[12.5px]"
						onClick={(): void => onSelect(allowed.map((file) => file.index))}
					>
						{t("downloads.files.all")}
					</Button>
				)}
			</div>
			<Tooltip.Provider delay={300} side="top" sideOffset={8} preset="snappy">
				<ul className="m-0 list-none divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card/60 p-0">
					{files.map((file) => {
						const fileReport = report?.files.find((row) => row.index === file.index);
						return (
							<DownloadDetailFile
								key={file.index}
								file={file}
								report={fileReport}
								release={file === main ? torrent.name : ""}
								badge={fileBadge(fileReport, report !== null)}
								doneBytes={doneBytes(file, torrent, stats)}
								moving={stats?.state === "downloading"}
								locked={busy || settled || isBlocked(file) || (file.selected && selected.length === 1)}
								// With one video the button under the list does the same.
								onWatch={videos > 1 && canWatch(torrent, state, file) ? (): void => onWatch(file.index) : null}
								onToggle={(on): void => onSelect(files.filter((row) => (row.index === file.index ? on : row.selected)).map((row) => row.index))}
							/>
						);
					})}
				</ul>
			</Tooltip.Provider>
			<p className="px-1 text-[12.5px] text-muted-foreground">{t("downloads.files.note")}</p>
		</div>
	);
}
