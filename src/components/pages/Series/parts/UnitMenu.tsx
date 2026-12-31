import {
	ArrowSquareOutIcon,
	ArrowsLeftRightIcon,
	BookOpenIcon,
	CheckCircleIcon,
	CircleIcon,
	ClosedCaptioningIcon,
	DownloadSimpleIcon,
	EyeIcon,
	EyeSlashIcon,
	FolderOpenIcon,
	InfoIcon,
	ListChecksIcon,
	ListPlusIcon,
	PlayIcon,
	ProhibitIcon,
	QueueIcon,
	SkipForwardIcon,
	XIcon,
	RewindIcon,
	ShareNetworkIcon,
} from "@phosphor-icons/react";
import { MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { clockText } from "@/components/session/utils/players.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { outsideText } from "@/components/session/utils/readers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useQueue from "@/components/session/utils/useQueue.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { bookOf, leftAt, targetOf } from "../utils/play.ts";
import MarkMenu from "./marks/MarkMenu.tsx";
import useMarkBad from "@/components/ui/safety/utils/useMarkBad.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type UnitMenuProps = { page: SeriesPageModel; unit: Unit; onShare: (file: LibraryFile) => void };

/**
 * What can be done with one episode, chapter or volume. The same on a right click and behind the three dots of the release picker.
 *
 * @example
 * ```tsx
 * <RightClickMenu row={<li />} items={<UnitMenu page={page} unit={unit} onShare={setSharing} />}>{card}</RightClickMenu>
 * ```
 */
export default function UnitMenu({ page, unit, onShare }: UnitMenuProps): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const { has, add, remove } = useQueue();
	const { value: reader } = useSettingsSlice("reader");
	const { value: external } = useSettingsSlice("reader.external");
	const { value: safety } = useSettingsSlice("safety");
	const markBad = useMarkBad();

	// Constants
	const { setWatched, markUpto, getUnit, compare, releasesState, detail, place, addSubtitles, inspect } = page;
	const { mode } = detail;
	const { state, file } = unit;
	const here = file && !file.missing ? file : null;
	const watched = state === "watched";
	const target = targetOf(detail, file, unit);
	const book = bookOf(detail, file, unit, t);
	const at = leftAt(unit);
	const queued = has(unit.id);
	const name = `${detail.series.title} ${unitName(unit, t)}`;
	const spoiler = page.asSpoiler(unit);
	const shown = page.shield.isShown(spoiler);
	const veiled = page.shield.hides("title", spoiler) || page.shield.hides("picture", spoiler);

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
			{mode === "anime" && (target ?? unit.download) && (
				<>
					<MenuItem icon={SkipForwardIcon} onClick={(): void => add([unit.id], true, name)}>
						{t("queue.next")}
					</MenuItem>
					<MenuItem icon={queued ? XIcon : QueueIcon} onClick={(): void => (queued ? remove(unit.id, name) : add([unit.id], false, name))}>
						{t(queued ? "queue.remove" : "queue.add")}
					</MenuItem>
				</>
			)}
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
			{(target ?? book ?? (mode === "anime" && unit.download)) && <MenuRule />}
			{!here && !unit.download && state !== "upcoming" && (
				<MenuItem icon={DownloadSimpleIcon} onClick={(): void => void getUnit(unit)}>
					{t("series.menu.get")}
				</MenuItem>
			)}
			{releasesState !== "off" && state !== "upcoming" && (
				<MenuItem icon={ArrowsLeftRightIcon} onClick={(): void => compare(unit)}>
					{t(here ? "series.compare.withBest" : "series.compare")}
				</MenuItem>
			)}
			<MenuItem icon={watched ? CircleIcon : CheckCircleIcon} onClick={(): void => setWatched(unit, !watched)}>
				{t(watched ? "series.menu.unwatched" : "series.menu.watched", { mode })}
			</MenuItem>
			{!watched && (
				<MenuItem icon={ListChecksIcon} onClick={(): void => markUpto(unit)}>
					{t("series.upto", { mode })}
				</MenuItem>
			)}
			{(veiled || (shown && !spoiler.seen)) && (
				<MenuItem icon={shown ? EyeSlashIcon : EyeIcon} onClick={(): void => page.shield.show(spoiler, !shown)}>
					{t(shown ? "series.shield.hide" : "series.shield.show")}
				</MenuItem>
			)}
			{unit.kind === "episode" && <MarkMenu page={page} unit={unit} />}
			{unit.kind === "special" && (
				<MenuItem icon={ListPlusIcon} onClick={(): void => place(unit)}>
					{t("series.place.action")}
				</MenuItem>
			)}
			{here && (
				<>
					<MenuRule />
					<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(here.path, t("series.file.gone"))}>
						{t("series.menu.show")}
					</MenuItem>
					{mode === "anime" && (
						<MenuItem icon={ClosedCaptioningIcon} onClick={(): void => addSubtitles(unit, here)}>
							{t("series.subtitle.action")}
						</MenuItem>
					)}
					<MenuItem icon={ShareNetworkIcon} onClick={(): void => onShare(here)}>
						{t("series.menu.share")}
					</MenuItem>
					<MenuItem icon={InfoIcon} onClick={(): void => inspect({ file: here, unit })}>
						{t("series.details.title")}
					</MenuItem>
					{safety.hashList && (
						<MenuItem icon={ProhibitIcon} onClick={(): void => markBad({ fileId: here.id }, name, { key: `file-${here.id}` })}>
							{t("safety.bad.action")}
						</MenuItem>
					)}
				</>
			)}
		</>
	);
}
