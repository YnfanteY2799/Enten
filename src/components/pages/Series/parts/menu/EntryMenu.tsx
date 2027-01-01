import { ArrowsLeftRightIcon, CrosshairIcon, IntersectIcon, ScissorsIcon, ListPlusIcon, WrenchIcon } from "@phosphor-icons/react";
import { MenuItem, SubMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { HeroAsk } from "./HeroDialogs.tsx";
import type { ReactNode } from "react";

type EntryMenuProps = {
	page: SeriesPageModel;
	file: LibraryFile | null;
	/** Its entry at a tracker can be another one. */
	hasTracker: boolean;
	onAsk: (what: HeroAsk) => void;
	onWrongSeries: () => void;
};

/**
 * What can be wrong with the entry itself: two that are one, one that is two, where it goes, or that it is another series.
 *
 * @example
 * ```tsx
 * <EntryMenu page={page} file={file} hasTracker onAsk={setAsked} onWrongSeries={move} />
 * ```
 */
export default function EntryMenu({ page, file, hasTracker, onAsk, onWrongSeries }: EntryMenuProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { parts, units, series } = page.detail;
	// A part of another series is changed there.
	const inside = parts.some((part) => part.kind === "merge" && part.way === "out");
	const joins = page.item !== null && !inside;
	const named = Boolean(series.seriesId) && hasTracker;

	if (!joins && !file && !named) return null;
	return (
		<SubMenu icon={WrenchIcon} label={t("series.more.entry")}>
			{joins && (
				<MenuItem icon={IntersectIcon} onClick={(): void => onAsk("join")}>
					{t("series.part.join.action")}
				</MenuItem>
			)}
			{file && !inside && units.length > 1 && (
				<MenuItem icon={ScissorsIcon} onClick={(): void => onAsk("split")}>
					{t("series.part.split.action")}
				</MenuItem>
			)}
			{joins && (
				<MenuItem icon={ListPlusIcon} onClick={(): void => page.place("series")}>
					{t("series.place.series.action")}
				</MenuItem>
			)}
			{file && (
				<MenuItem icon={ArrowsLeftRightIcon} onClick={onWrongSeries}>
					{t("series.more.wrong")}
				</MenuItem>
			)}
			{named && (
				<MenuItem icon={CrosshairIcon} onClick={(): void => onAsk("entry")}>
					{t("series.id.action")}
				</MenuItem>
			)}
		</SubMenu>
	);
}
