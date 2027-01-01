import { torrentDetails, type TransferPriority } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { usePlayerStore, watchRoute } from "@/stores/playerStore.ts";
import { arrivingRoute } from "@/stores/readerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useNavigate } from "react-router";
import useMarkBad from "@/components/ui/safety/utils/useMarkBad.ts";
import useSteadyCalls from "@/utils/hooks/useSteadyCalls.ts";
import { fullTitle } from "./queueOrder.ts";
import { revealDownload } from "./revealFiles.ts";

import type { DownloadsQueue } from "./useDownloadsQueue.ts";
import type { OpensAs } from "./useCanWatch.ts";
import type { TorrentActions } from "./useTorrentActions.ts";

/** Everything a row can do, by torrent id. */
export type RowCommands = {
	select: (id: number) => void;
	/** The detail sheet. */
	open: (id: number) => void;
	pause: (id: number) => void;
	resume: (id: number) => void;
	startNow: (id: number) => void;
	/** Before all of it is here (F120), in the player or the reader. Without `index` its first episode or chapter. */
	watchNow: (id: number, as: OpensAs, index?: number) => void;
	/** Some queued torrents in their new order. */
	move: (ids: ReadonlyArray<number>) => void;
	moveToEnd: (id: number, end: "front" | "back") => void;
	setPriority: (id: number, priority: TransferPriority) => void;
	/** Asks first. */
	remove: (id: number) => void;
	/** The Safety Check once more, for one it holds. */
	checkAgain: (id: number) => void;
	/** *This file is bad* (F121), with an Undo. */
	markBad: (id: number) => void;
	openFolder: (id: number) => void;
	copyName: (id: number) => void;
	copyMagnet: (id: number) => void;
	pauseMany: (ids: ReadonlyArray<number>) => void;
	resumeMany: (ids: ReadonlyArray<number>) => void;
};

type UseRowCommandsOptions = {
	queue: DownloadsQueue;
	actions: TorrentActions;
	onOpen: (id: number) => void;
	onSelect: (id: number) => void;
	onRemove: (id: number) => void;
};

/**
 * The commands of a row in one object, so the list, the row and its menu pass one prop instead of twelve.
 *
 * Trap: a folder only opens once the files passed the Safety Check. Before that they stay in quarantine, and the engine reports no folder.
 * Files moved or deleted outside Enten report none either; *Open folder* then says so in a toast.
 *
 * @example
 * ```ts
 * const commands = useRowCommands({ queue, actions, onOpen: setDetailId, onSelect: setSelectedId, onRemove: setRemovingId });
 * ```
 */
export default function useRowCommands({ queue, actions, onOpen, onSelect, onRemove }: UseRowCommandsOptions): RowCommands {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const markBad = useMarkBad();

	// Functions
	function setPriority(id: number, priority: TransferPriority): void {
		const row = queue.torrents.find((torrent) => torrent.id === id);
		if (!row) return;
		const options = { ...row.options, priority };
		queue.showOptions(id, options);
		void actions.setOptions(id, options);
	}

	function watchNow(id: number, as: OpensAs, index?: number): void {
		const row = queue.torrents.find((torrent) => torrent.id === id);
		if (!row) return;
		const name = queue.names[row.name];
		if (as === "read") {
			void navigate(arrivingRoute(id, index), { state: name?.series ?? row.name });
			return;
		}
		// The unit is that of the whole download, so not of one file in a pack.
		usePlayerStore.setState({ arriving: { torrentId: id, title: name?.series ?? row.name, unit: index === undefined ? (name?.unit ?? null) : null } });
		void navigate(watchRoute({ torrentId: id, index }));
	}

	async function copyMagnet(id: number): Promise<void> {
		if (!isTauriRuntime()) return;
		const { magnet } = await torrentDetails(id);
		await navigator.clipboard.writeText(magnet);
	}

	// The same object on every render, so a row that did not change is not drawn again with the page (`DownloadsRow` is memoized).
	return useSteadyCalls<RowCommands>({
		watchNow,
		setPriority,
		open: onOpen,
		select: onSelect,
		remove: onRemove,
		checkAgain: (id) => void actions.checkAgain(id),
		markBad: (id) => {
			const row = queue.torrents.find((torrent) => torrent.id === id);
			if (row) markBad({ torrentId: id }, fullTitle(queue.names[row.name], row.name), { key: `torrent-${id}`, forget: queue.refresh });
		},
		pause: (id) => void actions.pause(id),
		resume: (id) => void actions.resume(id),
		startNow: (id) => void actions.startNow(id),
		pauseMany: (ids) => void actions.pauseMany(ids),
		resumeMany: (ids) => void actions.resumeMany(ids),
		move: (ids) => void actions.reorder(queue.placeInLine(ids)),
		moveToEnd: (id, end) => void actions.reorder(queue.placeAtEnd(id, end)),
		openFolder: (id) => void revealDownload(id, t("downloads.folder.missing")),
		copyMagnet: (id) => void copyMagnet(id).catch(() => undefined),
		copyName: (id) => {
			const row = queue.torrents.find((torrent) => torrent.id === id);
			if (row) void navigator.clipboard.writeText(row.name).catch(() => undefined);
		},
	});
}
