import {
	ArrowsLeftRightIcon,
	CheckCircleIcon,
	CircleIcon,
	DownloadSimpleIcon,
	FolderOpenIcon,
	ListChecksIcon,
	ListPlusIcon,
	PlayIcon,
	RewindIcon,
	ShareNetworkIcon,
} from "@phosphor-icons/react";
import { MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { clockText } from "@/components/session/utils/players.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import { leftAt, targetOf } from "../utils/play.ts";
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

	// Constants
	const { setWatched, markUpto, getUnit, compare, releasesState, detail, place } = page;
	const { mode } = detail;
	const { state, file } = unit;
	const here = file && !file.missing ? file : null;
	const watched = state === "watched";
	const target = targetOf(detail, file, unit);
	const at = leftAt(unit);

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
			{target && <MenuRule />}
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
					<MenuItem icon={ShareNetworkIcon} onClick={(): void => onShare(here)}>
						{t("series.menu.share")}
					</MenuItem>
				</>
			)}
		</>
	);
}
