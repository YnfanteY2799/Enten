import DownloadsRow from "./DownloadsRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SafetyBadge } from "../utils/index.ts";
import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type DownloadsListProps = {
	items: ReadonlyArray<Torrent>;
	stats: Record<number, TorrentStats>;
	badges: Record<number, SafetyBadge>;
	selectedId: number | null;
	busyId: number | null;
	onSelect: (id: number) => void;
	onOpen: (id: number) => void;
	onPause: (id: number) => void;
	onResume: (id: number) => void;
	onRemove: (id: number) => void;
};

/**
 * Filtered queue list or empty copy.
 *
 * @example
 * ```tsx
 * <DownloadsList items={rows} stats={stats} … />
 * ```
 */
export default function DownloadsList(props: DownloadsListProps): ReactNode {
	// Props
	const { items, stats, badges, selectedId, busyId, onSelect, onOpen, onPause, onResume, onRemove } = props;

	// Hooks
	const t = useT();

	if (items.length === 0) {
		return <p className="py-10 text-center text-[14px] text-muted-foreground">{t("downloads.empty")}</p>;
	}

	return (
		<ul className="flex flex-col">
			{items.map((torrent) => (
				<DownloadsRow
					key={torrent.id}
					torrent={torrent}
					stats={stats[torrent.id]}
					selected={selectedId === torrent.id}
					busy={busyId === torrent.id}
					badge={badges[torrent.id] ?? "unchecked"}
					onSelect={(): void => onSelect(torrent.id)}
					onOpen={(): void => onOpen(torrent.id)}
					onPause={(): void => onPause(torrent.id)}
					onResume={(): void => onResume(torrent.id)}
					onRemove={(): void => onRemove(torrent.id)}
				/>
			))}
		</ul>
	);
}
