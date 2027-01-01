import { ArrowSquareOutIcon, BookOpenIcon, PlayIcon, QueueIcon, SkipForwardIcon, XIcon, RewindIcon } from "@phosphor-icons/react";
import { MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { outsideText } from "@/components/session/utils/readers.ts";
import { clockText } from "@/components/session/utils/players.ts";
import { bookOf, leftAt, targetOf } from "../../utils/play.ts";
import useQueue from "@/components/session/utils/useQueue.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** Plays it after the one that is on, or at the end. */
function QueueItems({ unitId, name }: { unitId: number; name: string }): ReactNode {
	// Hooks
	const t = useT();
	const { has, add, remove } = useQueue();

	// Constants
	const queued = has(unitId);

	return (
		<>
			<MenuItem icon={SkipForwardIcon} onClick={(): void => add([unitId], true, name)}>
				{t("queue.next")}
			</MenuItem>
			<MenuItem icon={queued ? XIcon : QueueIcon} onClick={(): void => (queued ? remove(unitId, name) : add([unitId], false, name))}>
				{t(queued ? "queue.remove" : "queue.add")}
			</MenuItem>
		</>
	);
}

/**
 * The part of the menu of an episode, chapter or volume that opens it: watch it, go on, play it after the one that is on, or read it.
 *
 * @example
 * ```tsx
 * <OpenItems detail={detail} unit={unit} name="Frieren episode 9" />
 * ```
 */
export default function OpenItems({ detail, unit, name }: { detail: SeriesDetail; unit: Unit; name: string }): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const { value: reader } = useSettingsSlice("reader");
	const { value: external } = useSettingsSlice("reader.external");

	// Constants
	const { mode } = detail;
	const target = targetOf(detail, unit.file, unit);
	const book = bookOf(detail, unit.file, unit, t);
	const at = leftAt(unit);
	const queues = mode === "anime" && Boolean(target ?? unit.download);

	return (
		<>
			{target && (
				<MenuItem icon={PlayIcon} onClick={(): void => play(target)}>
					{at === null ? t("series.menu.watch") : t("series.menu.resume", { at: clockText(at) })}
				</MenuItem>
			)}
			{target && at !== null && (
				<MenuItem icon={RewindIcon} onClick={(): void => play({ ...target, startS: 0 })}>
					{t("series.menu.again")}
				</MenuItem>
			)}
			{queues && <QueueItems unitId={unit.id} name={name} />}
			{book && (
				<MenuItem icon={BookOpenIcon} onClick={(): void => read(book)}>
					{t("reader.action")}
				</MenuItem>
			)}
			{book && reader.builtin && (
				<MenuItem icon={ArrowSquareOutIcon} onClick={(): void => read(book, true)}>
					{outsideText(external, t)}
				</MenuItem>
			)}
			{(target || book || queues) && <MenuRule />}
		</>
	);
}
