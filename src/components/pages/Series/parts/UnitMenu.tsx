import {
	ArrowsLeftRightIcon,
	CheckCircleIcon,
	CircleIcon,
	DownloadSimpleIcon,
	EyeIcon,
	EyeSlashIcon,
	ListChecksIcon,
	ListPlusIcon,
} from "@phosphor-icons/react";
import { MenuItem } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import MarkMenu from "./marks/MarkMenu.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import OpenItems from "./menu/OpenItems.tsx";
import FileItems from "./menu/FileItems.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type UnitMenuProps = { page: SeriesPageModel; unit: Unit; onShare: (file: LibraryFile) => void };

/** Shows what the shield hides of it, and hides it again. */
function SpoilerItem({ page: { shield, asSpoiler }, unit }: { page: SeriesPageModel; unit: Unit }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const spoiler = asSpoiler(unit);
	const shown = shield.isShown(spoiler);
	const veiled = shield.hides("title", spoiler) || shield.hides("picture", spoiler);

	return (
		(veiled || (shown && !spoiler.seen)) && (
			<MenuItem icon={shown ? EyeSlashIcon : EyeIcon} onClick={(): void => shield.show(spoiler, !shown)}>
				{t(shown ? "series.shield.hide" : "series.shield.show")}
			</MenuItem>
		)
	);
}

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
	const { setWatched, markUpto, getUnit, compare, releasesState, detail, place } = page;
	const { mode } = detail;
	const { state, file } = unit;
	const here = file && !file.missing ? file : null;
	const watched = state === "watched";
	const name = `${detail.series.title} ${unitName(unit, t)}`;

	return (
		<>
			<OpenItems detail={detail} unit={unit} name={name} />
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
			<SpoilerItem page={page} unit={unit} />
			{unit.kind === "episode" && <MarkMenu page={page} unit={unit} />}
			{unit.kind === "special" && (
				<MenuItem icon={ListPlusIcon} onClick={(): void => place(unit)}>
					{t("series.place.action")}
				</MenuItem>
			)}
			{here && <FileItems page={page} unit={unit} file={here} name={name} onShare={onShare} />}
		</>
	);
}
