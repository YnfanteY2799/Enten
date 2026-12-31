import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import DetailChecked from "./DetailChecked.tsx";
import DownloadDetailFile from "./DownloadDetailFile.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { fileBadge, isHeld, isUnfiled, liveState, progressOf } from "../utils/index.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import useCanWatch, { type OpensAs } from "../utils/useCanWatch.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { MetaFile, Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { DetailFeed } from "../utils/useTorrentDetails.ts";
import type { SafetyReport } from "@/api/Safety/index.ts";
import type { ReactNode } from "react";

type DetailFilesProps = {
	torrent: Torrent;
	stats: TorrentStats | undefined;
	report: SafetyReport | null;
	/** `undefined` until the engine answers. */
	details: Pick<DetailFeed, "here" | "refused"> | undefined;
	busy: boolean;
	/** Indexes of every file it should have. */
	onSelect: (indexes: Array<number>) => void;
	onWatch: (as: OpensAs, index: number) => void;
};

/** Bytes of one file that are here, or `null` when only the engine could say and it is not running. */
function doneBytes(file: MetaFile, torrent: Torrent, stats: TorrentStats | undefined, here: boolean): number | null {
	if (here) return file.sizeBytes;
	const live = stats?.fileProgress[file.index];
	if (live !== undefined) return live;
	if (!file.selected) return 0;
	if (torrent.completedAt !== null) return file.sizeBytes;
	return torrent.files.length === 1 ? torrent.doneBytes : null;
}

/**
 * The files inside, which of them to download, and what the Safety Check said about each. A finished download can get more of them.
 *
 * Trap: the last selected file cannot be unticked. With nothing left to fetch the engine would call the download finished. It can when others are
 * here already: then the download is finished again with those.
 *
 * @example
 * ```tsx
 * <DetailFiles torrent={torrent} stats={stats} report={report} details={details} busy={false} onSelect={setFiles} onWatch={watch} />
 * ```
 */
export default function DetailFiles({ torrent, stats, report, details, busy, onSelect, onWatch }: DetailFilesProps): ReactNode {
	// Hooks
	const t = useT();
	const canWatch = useCanWatch();

	// Constants
	const { files } = torrent;
	const done = torrent.completedAt !== null;
	const isHere = (file: MetaFile): boolean => details?.here.includes(file.index) ?? false;
	// One that was deleted since then is not here any more, and can be picked again.
	const isPicked = (file: MetaFile): boolean => isHere(file) || (file.selected && !(done && details));
	const isRefused = (file: MetaFile): boolean =>
		(details?.refused.includes(file.index) ?? false) || report?.files.find((row) => row.index === file.index)?.decision === "block";
	const picked = files.filter(isPicked);
	const missing = files.filter((file) => !isPicked(file) && !isRefused(file));
	const hasSome = files.some(isHere);
	const main = files.reduce<MetaFile | undefined>((best, file) => (best && best.sizeBytes >= file.sizeBytes ? best : file), undefined);
	const state = liveState(torrent, stats);
	const several = files.filter((file) => canWatch(torrent, state, file)).length > 1;
	const checking = state === "scanning" || state === "metadata" || (state === "downloading" && progressOf(torrent, stats).fraction >= 1);
	const settled = checking || isHeld(torrent, state) || isUnfiled(torrent, state) || (done && !details);

	// Functions
	function isLocked(file: MetaFile): boolean {
		if (busy || settled || isHere(file)) return true;
		return isPicked(file) ? picked.length === 1 : isRefused(file);
	}

	function pick(file: MetaFile, on: boolean): void {
		onSelect(files.filter((row) => (row.index === file.index ? on : isPicked(row))).map((row) => row.index));
	}

	return (
		<div className="flex flex-col gap-3">
			<div className="flex min-h-8 items-center justify-between gap-3">
				<p className="text-[13px] text-foreground/80 tabular-nums">
					{t("downloads.files.selected", { n: picked.length, total: files.length })} · {formatSizeBytes(picked.reduce((sum, file) => sum + file.sizeBytes, 0))}
				</p>
				{!settled && missing.length > 0 && (
					<Button
						size="sm"
						type="button"
						variant="outline"
						disabled={busy}
						className="rounded-full px-3.5 text-[12.5px]"
						onClick={(): void => onSelect([...picked, ...missing].map((file) => file.index))}
					>
						{t(hasSome ? "downloads.files.rest" : "downloads.files.all")}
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
								file={{ ...file, selected: isPicked(file) }}
								report={fileReport}
								mode={report?.mode ?? "anime"}
								release={file === main ? torrent.name : ""}
								badge={fileBadge(fileReport, report !== null)}
								doneBytes={doneBytes(file, torrent, stats, isHere(file))}
								moving={stats?.state === "downloading"}
								locked={isLocked(file)}
								// With only one the button under the list does the same.
								opens={several ? canWatch(torrent, state, file) : null}
								onWatch={(as): void => onWatch(as, file.index)}
								onToggle={(on): void => pick(file, on)}
							/>
						);
					})}
				</ul>
			</Tooltip.Provider>
			<DetailChecked torrentId={torrent.id} state={state} />
			<p className="px-1 text-[12.5px] text-muted-foreground">
				{!settled && hasSome && missing.length > 0 && <>{t("downloads.files.more")} </>}
				{t("downloads.files.note")}
			</p>
		</div>
	);
}
