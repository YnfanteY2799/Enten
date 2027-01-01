import { cn } from "@/utils/functions/helpers.ts";
import DownloadsEmpty from "./DownloadsEmpty.tsx";
import DownloadsList from "./DownloadsList.tsx";
import DirectSection from "./DirectSection.tsx";

import type { DirectCommands } from "../utils/useDirectCommands.ts";
import type { DirectQueue } from "../utils/useDirectQueue.ts";
import type { ComponentProps, ReactNode } from "react";

type DownloadsListsProps = ComponentProps<typeof DownloadsList> & {
	hasList: boolean;
	hasDirect: boolean;
	direct: DirectQueue;
	directCommands: DirectCommands;
};

/**
 * The torrents, and the files that come straight from a host next to them where there is room.
 *
 * @example
 * ```tsx
 * <DownloadsLists hasList hasDirect={false} direct={direct} directCommands={directCommands} tab={tab} mode={mode} queue={queue} … />
 * ```
 */
export default function DownloadsLists({ hasList, hasDirect, direct, directCommands, ...list }: DownloadsListsProps): ReactNode {
	// Constants
	const { tab, mode, onAdd } = list;

	return (
		<div className="@container">
			<div className={cn("grid gap-x-10 gap-y-9", hasList && hasDirect && "@min-[66rem]:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]")}>
				{hasList && <DownloadsList {...list} />}
				{hasDirect && <DirectSection queue={direct} commands={directCommands} onAdd={onAdd} />}
				{!hasList && !hasDirect && <DownloadsEmpty tab={tab} mode={mode} onAdd={onAdd} />}
			</div>
		</div>
	);
}
