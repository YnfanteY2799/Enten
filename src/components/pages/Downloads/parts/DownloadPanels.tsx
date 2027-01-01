import DownloadDetailSheet from "./DownloadDetailSheet.tsx";
import { isHeld, liveState } from "../utils/index.ts";
import { useTorrentStats } from "../utils/liveStats.ts";
import { fullTitle } from "../utils/queueOrder.ts";
import RemoveDialog from "./RemoveDialog.tsx";

import type { DownloadsQueue } from "../utils/useDownloadsQueue.ts";
import type { TorrentActions } from "../utils/useTorrentActions.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";
import type { TransferOptions } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type DownloadPanelsProps = {
	queue: DownloadsQueue;
	actions: TorrentActions;
	commands: RowCommands;
	/** The download whose details are open. An id that is not in the list opens nothing. */
	detailId: number;
	/** The one about to be removed. */
	removingId: number | null;
	onCloseDetail: () => void;
	onCloseRemove: () => void;
	onRemove: (id: number, deleteFiles: boolean, name: string) => void;
};

/**
 * What opens over the list for one download: its detail sheet, and the question before it is removed.
 *
 * @example
 * ```tsx
 * <DownloadPanels queue={queue} actions={actions} commands={commands} detailId={4} removingId={null} … />
 * ```
 */
export default function DownloadPanels(props: DownloadPanelsProps): ReactNode {
	// Props
	const { queue, actions, commands, detailId, removingId, onCloseDetail, onCloseRemove, onRemove } = props;

	// Hooks
	const detailStats = useTorrentStats(detailId);

	// Functions
	function saveOptions(id: number, options: TransferOptions): void {
		queue.showOptions(id, options);
		void actions.setOptions(id, options);
	}

	function renderDetail(): ReactNode {
		const torrent = queue.torrents.find((row) => row.id === detailId) ?? null;
		return (
			<DownloadDetailSheet
				torrent={torrent}
				commands={commands}
				error={actions.error}
				stats={detailStats}
				ahead={queue.ahead[detailId]}
				name={queue.names[torrent?.name ?? ""]}
				busy={actions.busyId === detailId}
				badge={queue.badges[detailId] ?? "unchecked"}
				report={queue.reports[torrent?.infohash ?? ""] ?? null}
				onClose={onCloseDetail}
				onOptions={saveOptions}
				onFiles={(id, indexes): void => void actions.setFiles(id, indexes)}
			/>
		);
	}

	function renderRemove(): ReactNode {
		const row = queue.torrents.find((torrent) => torrent.id === removingId);
		const target = row ? { id: row.id, name: fullTitle(queue.names[row.name], row.name), held: isHeld(row, liveState(row, queue.states[row.id])) } : null;
		return <RemoveDialog target={target} onClose={onCloseRemove} onRemove={(id, deleteFiles): void => onRemove(id, deleteFiles, target?.name ?? "")} />;
	}

	return (
		<>
			{renderDetail()}
			{renderRemove()}
		</>
	);
}
