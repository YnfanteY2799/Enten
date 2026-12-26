import { CheckCircleIcon, CircleIcon, DownloadSimpleIcon, FolderOpenIcon, ListChecksIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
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

	// Constants
	const { setWatched, markUpto, getUnit, detail } = page;
	const { mode } = detail;
	const { state, file } = unit;
	const here = file && !file.missing ? file : null;
	const watched = state === "watched";

	return (
		<>
			{!here && !unit.download && state !== "upcoming" && (
				<MenuItem icon={DownloadSimpleIcon} onClick={(): void => void getUnit(unit)}>
					{t("series.menu.get")}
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
