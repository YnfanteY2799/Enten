import {
	ArrowsLeftRightIcon,
	ArrowSquareOutIcon,
	ArrowCounterClockwiseIcon,
	ClockCounterClockwiseIcon,
	CrosshairIcon,
	CheckIcon,
	DotsThreeCircleIcon,
	IntersectIcon,
	ScissorsIcon,
	SubtitlesIcon,
	BroomIcon,
	ListPlusIcon,
	FolderOpenIcon,
	FolderSimpleIcon,
	MagnifyingGlassIcon,
	PencilSimpleIcon,
	PlayIcon,
	TagIcon,
	TextAaIcon,
	WrenchIcon,
} from "@phosphor-icons/react";
import { MENU_ITEM, MENU_POPUP, MenuItem, MenuRule, SubMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { playerDetectOptions, seriesSetPlayer } from "@/api/Player/index.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { playerName } from "@/components/session/utils/players.ts";
import { trackerPage } from "@/utils/functions/seriesRef.ts";
import { TRACKER_NAMES } from "@/utils/consts/trackers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { openUrl } from "@tauri-apps/plugin-opener";
import { cn, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { showToast } from "@/stores/undoStore.ts";
import { useQuery } from "@tanstack/react-query";
import CleanupDialog from "@/components/pages/Library/parts/cleanup/CleanupDialog.tsx";
import MoveDialog from "@/components/pages/Library/parts/MoveDialog.tsx";
import TidyDialog from "@/components/pages/Library/parts/tidy/TidyDialog.tsx";
import { libraryFoldersOptions } from "@/api/Library/index.ts";
import { Menu } from "@base-ui/react/menu";
import { useNavigate } from "react-router";
import { useState } from "react";
import { PILL } from "./card.ts";
import HistoryDialog from "./HistoryDialog.tsx";
import ShieldMenu from "./ShieldMenu.tsx";
import PartDialog, { type PartKind } from "./joining/PartDialog.tsx";
import EntryDialog from "./joining/EntryDialog.tsx";

/** The choice for "the usual one". */
const USUAL = "usual";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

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
	const [moving, setMoving] = useState<boolean>(false);
	const [tidying, setTidying] = useState<boolean>(false);
	const [looking, setLooking] = useState<boolean>(false);
	const [cleaning, setCleaning] = useState<boolean>(false);
	const [parting, setParting] = useState<PartKind | null>(null);
	const [naming, setNaming] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const [, patchParams] = useUrlParams();

	const { value: external } = useSettingsSlice("player.external");
	const { value: prefs } = useSettingsSlice("player");
	const { value: trackers } = useSettingsSlice("trackers");
	const { data: found } = useQuery({ ...playerDetectOptions, enabled: page.detail.mode === "anime" && isTauriRuntime() });
	const { data: folders = [] } = useQuery({ ...libraryFoldersOptions(page.detail.mode), enabled: isTauriRuntime() });

	// Constants
	const { player } = page.detail;
	const usual = prefs.builtin ? "enten" : external.kind;
	const others = (found ?? []).filter(({ kind }) => kind !== usual);
	const { series, mode, units, extras, ids } = page.detail;
	const file = [...units.map((unit) => unit.file), ...extras].find((one) => one && !one.missing);
	const { title, titleRomaji } = series;
	const main = trackers.main === "local" ? null : trackers.main;
	const seen = ids.find(({ provider }) => provider === main) ?? ids[0] ?? series.seriesRef;
	// A part of another series is changed there.
	const inside = page.detail.parts.some((part) => part.kind === "merge" && part.way === "out");

	// Functions
	function openWith(choice: string): void {
		const kind = found?.find((one) => one.kind === choice)?.kind ?? null;
		if (series.seriesId === null || series.seriesId === undefined) return;
		void seriesSetPlayer(series.seriesId, kind).catch((cause: unknown) =>
			showToast({ key: "player", tone: "error", text: ipcMessage(cause, t("undo.failed")) }),
		);
	}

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
							{page.item && (
								<MenuItem icon={PencilSimpleIcon} onClick={(): void => page.edits.open(page.item?.seriesId ?? 0)}>
									{t("library.editor.action")}
								</MenuItem>
							)}
							{page.item && (page.item.againSince !== null || page.item.done > 0) && (
								<>
									<MenuItem icon={ArrowCounterClockwiseIcon} onClick={(): void => page.setStatus(page.item?.againSince === null ? "repeating" : "completed")}>
										{t(page.item.againSince === null ? "series.again.start" : "series.again.stop", { mode })}
									</MenuItem>
									<MenuItem icon={ClockCounterClockwiseIcon} onClick={(): void => setLooking(true)}>
										{t("series.history.action", { mode })}
									</MenuItem>
								</>
							)}
							{(page.item ?? file) && <MenuRule />}
							{(file ?? page.item) && (
								<SubMenu icon={FolderSimpleIcon} label={t("series.more.files")}>
									{file && (
										<MenuItem icon={FolderOpenIcon} onClick={(): void => void revealFiles(file.path, t("series.file.gone"))}>
											{t("series.more.folder")}
										</MenuItem>
									)}
									{page.addSeason && (
										<MenuItem icon={SubtitlesIcon} onClick={page.addSeason}>
											{t("series.subtitle.seasonAction")}
										</MenuItem>
									)}
									{file && series.seriesId && (
										<MenuItem icon={TextAaIcon} onClick={(): void => setTidying(true)}>
											{t("library.tidy.title")}
										</MenuItem>
									)}
									{file && page.item && folders.length > 1 && (
										<MenuItem icon={FolderSimpleIcon} onClick={(): void => setMoving(true)}>
											{t("library.move.action")}
										</MenuItem>
									)}
									{page.item && (
										<MenuItem icon={BroomIcon} onClick={(): void => setCleaning(true)}>
											{t("library.cleanup.action")}
										</MenuItem>
									)}
								</SubMenu>
							)}
							{((page.item && !inside) || file || (series.seriesId && main)) && (
								<SubMenu icon={WrenchIcon} label={t("series.more.entry")}>
									{page.item && !inside && (
										<MenuItem icon={IntersectIcon} onClick={(): void => setParting("join")}>
											{t("series.part.join.action")}
										</MenuItem>
									)}
									{file && !inside && units.length > 1 && (
										<MenuItem icon={ScissorsIcon} onClick={(): void => setParting("split")}>
											{t("series.part.split.action")}
										</MenuItem>
									)}
									{page.item && !inside && (
										<MenuItem icon={ListPlusIcon} onClick={(): void => page.place("series")}>
											{t("series.place.series.action")}
										</MenuItem>
									)}
									{file && (
										<MenuItem icon={ArrowsLeftRightIcon} onClick={onWrongSeries}>
											{t("series.more.wrong")}
										</MenuItem>
									)}
									{series.seriesId && main && (
										<MenuItem icon={CrosshairIcon} onClick={(): void => setNaming(true)}>
											{t("series.id.action")}
										</MenuItem>
									)}
								</SubMenu>
							)}
							{usual !== "none" && (others.length > 0 || player !== null) && (
								<SubMenu icon={PlayIcon} label={t("series.more.openWith")}>
									<Menu.RadioGroup aria-label={t("series.openWith")} value={player ?? USUAL} onValueChange={openWith}>
										{[USUAL, ...others.map(({ kind }) => kind)].map((choice) => (
											<Menu.RadioItem key={choice} value={choice} closeOnClick className={MENU_ITEM}>
												<span className="grid size-4 shrink-0 place-items-center">
													<Menu.RadioItemIndicator>
														<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
													</Menu.RadioItemIndicator>
												</span>
												{choice === USUAL
													? t("series.openWith.usual", { player: playerName(usual, t) })
													: (found?.find(({ kind }) => kind === choice)?.name ?? choice)}
											</Menu.RadioItem>
										))}
									</Menu.RadioGroup>
								</SubMenu>
							)}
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
							{seen && (
								<MenuItem icon={ArrowSquareOutIcon} onClick={(): void => void openUrl(trackerPage(seen, mode)).catch(() => undefined)}>
									{t("series.more.anilist", { tracker: TRACKER_NAMES[seen.provider] })}
								</MenuItem>
							)}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{series.seriesId && <TidyDialog mode={mode} open={tidying} seriesIds={[series.seriesId]} onClose={(): void => setTidying(false)} />}
			{series.seriesId && <HistoryDialog mode={mode} title={title} open={looking} seriesId={series.seriesId} onOpenChange={setLooking} />}
			{series.seriesId && (
				<CleanupDialog mode={mode} open={cleaning} onOpenChange={setCleaning} only={{ seriesId: series.seriesId, collectionId: null, name: title }} />
			)}
			<EntryDialog detail={page.detail} open={naming} onClose={(): void => setNaming(false)} />
			<PartDialog page={page} kind={parting} onClose={(): void => setParting(null)} />
			<MoveDialog mode={mode} folder={file?.path ?? null} items={moving && page.item ? [page.item] : null} onClose={(): void => setMoving(false)} />
		</>
	);
}
