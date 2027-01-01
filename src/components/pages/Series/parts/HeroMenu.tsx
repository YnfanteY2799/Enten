import {
	ArrowSquareOutIcon,
	ArrowCounterClockwiseIcon,
	ClockCounterClockwiseIcon,
	DotsThreeCircleIcon,
	MagnifyingGlassIcon,
	PencilSimpleIcon,
	TagIcon,
} from "@phosphor-icons/react";
import { MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { playerDetectOptions } from "@/api/Player/index.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { trackerPage } from "@/utils/functions/seriesRef.ts";
import { TRACKER_NAMES } from "@/utils/consts/trackers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { openUrl } from "@tauri-apps/plugin-opener";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { libraryFoldersOptions, type LibraryFile, type SeriesDetail } from "@/api/Library/index.ts";
import { Menu } from "@base-ui/react/menu";
import { useNavigate } from "react-router";
import { useState, type ReactNode } from "react";
import { PILL } from "./card.ts";
import ShieldMenu from "./ShieldMenu.tsx";
import HeroDialogs, { type HeroAsk } from "./menu/HeroDialogs.tsx";
import FilesMenu from "./menu/FilesMenu.tsx";
import EntryMenu from "./menu/EntryMenu.tsx";
import PlayerMenu from "./menu/PlayerMenu.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";

/** One of its files that is here. */
function fileOf({ units, extras }: SeriesDetail): LibraryFile | null {
	return [...units.map((unit) => unit.file), ...extras].find((one) => one && !one.missing) ?? null;
}

/** What is only for a series of the library: *Edit*, watching it again, and when it was watched. */
function OwnItems({ page, onHistory }: { page: SeriesPageModel; onHistory: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { item, detail } = page;
	const { mode } = detail;

	if (!item) return null;
	return (
		<>
			<MenuItem icon={PencilSimpleIcon} onClick={(): void => page.edits.open(item.seriesId)}>
				{t("library.editor.action")}
			</MenuItem>
			{(item.againSince !== null || item.done > 0) && (
				<>
					<MenuItem icon={ArrowCounterClockwiseIcon} onClick={(): void => page.setStatus(item.againSince === null ? "repeating" : "completed")}>
						{t(item.againSince === null ? "series.again.start" : "series.again.stop", { mode })}
					</MenuItem>
					<MenuItem icon={ClockCounterClockwiseIcon} onClick={onHistory}>
						{t("series.history.action", { mode })}
					</MenuItem>
				</>
			)}
		</>
	);
}

/** Its page at the main tracker, or at another one that knows it. */
function TrackerItem({ detail: { ids, series, mode }, main }: { detail: SeriesDetail; main: string | null }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const seen = ids.find(({ provider }) => provider === main) ?? ids[0] ?? series.seriesRef;

	return (
		seen && (
			<MenuItem icon={ArrowSquareOutIcon} onClick={(): void => void openUrl(trackerPage(seen, mode)).catch(() => undefined)}>
				{t("series.more.anilist", { tracker: TRACKER_NAMES[seen.provider] })}
			</MenuItem>
		)
	);
}

/**
 * *More*: *Edit*, watching it again and when it was watched; then by kind what is done with its *Files*, what is wrong with the entry itself, and
 * the player this series opens in (F124); then a search of your own and its page at the tracker.
 *
 * @example
 * ```tsx
 * <HeroMenu page={page} onWrongSeries={() => setMoving(files)} />
 * ```
 */
export default function HeroMenu({ page, compact = false, onWrongSeries }: { page: SeriesPageModel; compact?: boolean; onWrongSeries: () => void }): ReactNode {
	// State
	const [asked, setAsked] = useState<HeroAsk | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const [, patchParams] = useUrlParams();
	const { value: external } = useSettingsSlice("player.external");
	const { value: prefs } = useSettingsSlice("player");
	const { value: trackers } = useSettingsSlice("trackers");
	const { data: found = [] } = useQuery({ ...playerDetectOptions, enabled: page.detail.mode === "anime" && isTauriRuntime() });
	const { data: folders = [] } = useQuery({ ...libraryFoldersOptions(page.detail.mode), enabled: isTauriRuntime() });

	// Constants
	const usual = prefs.builtin ? "enten" : external.kind;
	const { series, mode } = page.detail;
	const file = fileOf(page.detail);
	const { title, titleRomaji } = series;
	const main = trackers.main === "local" ? null : trackers.main;

	return (
		<>
			<Menu.Root modal={false}>
				<Menu.Trigger
					aria-label={compact ? t("series.more") : undefined}
					className={cn(
						FOCUS_RING,
						compact ? "grid size-9 place-items-center rounded-full text-foreground/70 hover:bg-foreground/8 hover:text-foreground" : PILL,
					)}
				>
					<DotsThreeCircleIcon aria-hidden weight="bold" className="size-4.5" />
					{!compact && t("series.more")}
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={6} className="z-50 outline-none">
						<Menu.Popup className={MENU_POPUP}>
							<OwnItems page={page} onHistory={(): void => setAsked("history")} />
							{(page.item ?? file) && <MenuRule />}
							<FilesMenu page={page} file={file} canMove={folders.length > 1} onAsk={setAsked} />
							<EntryMenu page={page} file={file} hasTracker={main !== null} onAsk={setAsked} onWrongSeries={onWrongSeries} />
							<PlayerMenu detail={page.detail} usual={usual} found={found} />
							{series.seriesId && <ShieldMenu mode={mode} seriesId={series.seriesId} />}
							{mode === "anime" && page.units.length > 0 && (
								<MenuItem icon={TagIcon} onClick={(): void => patchParams({ guide: "1" })}>
									{t("series.marks.title")}
								</MenuItem>
							)}
							{(page.item ?? file ?? series.seriesId) && <MenuRule />}
							<MenuItem icon={MagnifyingGlassIcon} onClick={(): void => void navigate(`/Search?q=${encodeURIComponent(titleRomaji ?? title)}`)}>
								{t("series.more.search")}
							</MenuItem>
							<TrackerItem detail={page.detail} main={main} />
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<HeroDialogs page={page} file={file} asked={asked} onClose={(): void => setAsked(null)} />
		</>
	);
}
