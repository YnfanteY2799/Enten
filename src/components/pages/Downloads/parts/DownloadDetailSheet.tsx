import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { canPause, canResume, errorText, heldFile, isHeld, liveState, progressOf } from "../utils/index.ts";
import { BookOpenIcon, FolderOpenIcon, PauseIcon, PlayIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes, formatSpeed } from "@/utils/functions/helpers.ts";
import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import useTorrentDetails from "../utils/useTorrentDetails.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import DitherProgress from "./DitherProgress.tsx";
import { sentWords } from "@/utils/functions/sentWords.ts";
import { rowCopy } from "../utils/rowCopy.ts";
import DetailTrackers from "./DetailTrackers.tsx";
import DetailOptions from "./DetailOptions.tsx";
import DetailPieces from "./DetailPieces.tsx";
import DetailFiles from "./DetailFiles.tsx";
import DetailPeers from "./DetailPeers.tsx";
import DetailEmpty from "./DetailEmpty.tsx";
import { useState, type ReactNode } from "react";
import useCanWatch from "../utils/useCanWatch.ts";
import SeriesTile from "./SeriesTile.tsx";
import RowChips from "./RowChips.tsx";

import type { Torrent, TorrentStats, TransferOptions } from "@/api/Torrents/index.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";
import { fullTitle, type ReleaseName } from "../utils/queueOrder.ts";
import type { SafetyReport } from "@/api/Safety/index.ts";
import type { SafetyBadge } from "@/types/common.ts";

type DownloadDetailSheetProps = {
	torrent: Torrent | null;
	stats: TorrentStats | undefined;
	name: ReleaseName | undefined;
	report: SafetyReport | null;
	badge: SafetyBadge;
	/** Torrents that start before this one, while it is queued. */
	ahead: number | undefined;
	busy: boolean;
	error: string | null;
	commands: RowCommands;
	onClose: () => void;
	onFiles: (id: number, indexes: Array<number>) => void;
	onOptions: (id: number, options: TransferOptions) => void;
};

type DetailTab = "files" | "options" | "pieces" | "peers" | "trackers";

const DETAIL_TABS: ReadonlyArray<DetailTab> = ["files", "options", "pieces", "peers", "trackers"];

const BUTTON = "h-9 rounded-full px-4 text-[13px]";

function Stat({ label, className, children }: { label: string; className?: string; children: ReactNode }): ReactNode {
	return (
		<div className={cn("min-w-0", className)}>
			<dt className="text-[12px] text-muted-foreground">{label}</dt>
			<dd className="m-0 mt-0.5 truncate text-[14px] font-semibold tabular-nums">{children}</dd>
		</div>
	);
}

type DetailHeadProps = Pick<DownloadDetailSheetProps, "badge" | "ahead"> & { torrent: Torrent; title: string };

/**
 * What it is, and what is special about it.
 *
 * Why: no "goes to" folder here. Until it is done the files are in Enten's own folder; then *Open folder* opens where they were filed.
 */
function DetailHead({ torrent, title, badge, ahead }: DetailHeadProps): ReactNode {
	return (
		<Header className="flex-row items-start gap-4 pe-10 text-start">
			<SeriesTile id={`torrent-${torrent.id}`} size="lg" />
			<div className="min-w-0 flex-1">
				<Title className="font-heading text-[25px] leading-tight font-bold tracking-tight text-balance">{title}</Title>
				<Description className="mt-1.5 font-mono text-[12px] leading-snug break-all text-muted-foreground">{torrent.name}</Description>
				<div className="mt-2.5 flex flex-wrap items-center gap-1.5">
					<RowChips torrent={torrent} badge={badge} upNext={ahead === 0} opens={null} onWatch={(): undefined => undefined} />
				</div>
			</div>
		</Header>
	);
}

/** How far it is, and the numbers you look for first. */
function DetailProgress({
	torrent,
	title,
	stats,
	ahead,
}: Pick<DetailHeadProps, "torrent" | "title" | "ahead"> & Pick<DownloadDetailSheetProps, "stats">): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Constants
	const state = liveState(torrent, stats);
	const { done, total, fraction } = progressOf(torrent, stats);
	const { sentence, status } = rowCopy({ torrent, stats, ahead, locale, t });
	const moving = state === "downloading";
	const scanning = state === "scanning" || state === "metadata";
	const sent = sentWords(torrent, stats, locale, t);

	return (
		<div className="flex flex-col gap-2.5 px-1">
			<p className="flex items-baseline justify-between gap-3 text-[13.5px]">
				<span className="text-foreground/85">{sentence}</span>
				<span className="shrink-0 font-medium tabular-nums">{status}</span>
			</p>
			{(fraction < 1 || scanning) && !isHeld(torrent, state) && (
				<DitherProgress
					rows={11}
					label={title}
					fraction={state === "metadata" ? null : fraction}
					motion={moving ? "flow" : scanning ? "scan" : "still"}
					className={moving || scanning ? "text-primary" : "text-muted-foreground"}
				/>
			)}
			<dl className="m-0 grid grid-cols-4 gap-4 pt-1 max-[28rem]:grid-cols-2">
				<Stat label={t("downloads.detail.progress")}>
					{Math.floor(fraction * 100)}%<span className="font-normal text-muted-foreground"> · {formatSizeBytes(fraction < 1 ? done : total)}</span>
				</Stat>
				<Stat label={t("downloads.detail.down")}>{formatSpeed(stats?.downloadBps ?? 0)}</Stat>
				<Stat label={t("downloads.detail.up")}>{formatSpeed(stats?.uploadBps ?? 0)}</Stat>
				<Stat label={t("downloads.detail.peers")}>
					{stats?.peers ?? 0} / {stats?.seeds ?? 0}
				</Stat>
				{sent && (
					<Stat label={t("downloads.detail.sent")} className="col-span-full">
						{sent}
					</Stat>
				)}
			</dl>
		</div>
	);
}

/**
 * One download up close, in a sheet on the right: its files, its own options, the map of its pieces, who it comes from, and where it asks.
 *
 * Trap: pieces, peers and trackers are asked for once a second, and only while the sheet is open.
 *
 * @example
 * ```tsx
 * <DownloadDetailSheet torrent={row} stats={stats} name={name} report={report} badge="clean" commands={commands} … />
 * ```
 */
export default function DownloadDetailSheet(props: DownloadDetailSheetProps): ReactNode {
	// Props
	const { torrent, stats, name, report, badge, ahead, busy, error, commands, onClose, onFiles, onOptions } = props;

	// State
	const [tab, setTab] = useState<DetailTab>("files");

	// Hooks
	const { t } = useIntl();
	const details = useTorrentDetails(torrent?.id ?? null);
	const canWatch = useCanWatch();

	// Constants
	const open = torrent !== null;
	const state = torrent ? liveState(torrent, stats) : "queued";
	const opens = torrent && canWatch(torrent, state);
	const title = fullTitle(name, torrent?.name ?? "");
	const onOpenChange = (next: boolean): void => {
		if (!next) onClose();
	};

	// Functions
	function renderTab(row: Torrent): ReactNode {
		switch (tab) {
			case "files":
				return (
					<DetailFiles
						busy={busy}
						stats={stats}
						torrent={row}
						report={report}
						details={details}
						onSelect={(indexes): void => onFiles(row.id, indexes)}
						onWatch={(as, index): void => commands.watchNow(row.id, as, index)}
					/>
				);
			case "options":
				return <DetailOptions options={row.options} busy={busy} onChange={(options): void => onOptions(row.id, options)} />;
			case "pieces":
				return <DetailPieces torrent={row} pieces={details?.pieces} moving={state === "downloading"} />;
			case "peers":
				return <DetailPeers peers={details?.peers ?? []} connected={stats?.peers ?? 0} />;
			case "trackers":
				return details ? (
					<DetailTrackers trackers={details.trackers} dhtNodes={details.dhtNodes} private={details.private} />
				) : (
					<DetailEmpty>{t("downloads.trackers.none")}</DetailEmpty>
				);
			default: {
				const _exhaustive: never = tab;
				return _exhaustive;
			}
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content size="lg" open={open} dismissible backdrop="blur" showCloseButton position="right" onOpenChange={onOpenChange} className="max-h-dvh">
				{torrent && (
					<div className="flex min-h-0 flex-1 flex-col gap-5">
						<DetailHead badge={badge} ahead={ahead} title={title} torrent={torrent} />
						<DetailProgress stats={stats} ahead={ahead} title={title} torrent={torrent} />
						<FormError>{error ?? (state === "error" && !isHeld(torrent, state) ? torrent.error && errorText(torrent.error, t) : null)}</FormError>
						{isHeld(torrent, state) && (
							<div data-held className="-mt-2 px-1 text-[13px] text-pretty text-muted-foreground">
								<p className="font-mono text-[12.5px] break-all text-foreground/85">{heldFile(torrent.error ?? "")}</p>
								<p className="mt-1">{t("downloads.held.note")}</p>
							</div>
						)}
						<Tabs
							lazy
							// The pill would spring from where the sheet was while it slides in, and land next to its tab.
							animate={false}
							size="sm"
							value={tab}
							variant="pill"
							className="flex min-h-0 flex-1 flex-col"
							onValueChange={(next): void => setTab(DETAIL_TABS.find((value) => value === next) ?? "files")}
						>
							<Tabs.List overflow aria-label={t("downloads.detail.tabs")} className="shrink-0 self-start rounded-full bg-foreground/6 p-1">
								{DETAIL_TABS.map((value) => (
									<Tabs.Trigger
										key={value}
										value={value}
										indicatorClassName="rounded-full bg-foreground"
										className={cn("px-3.5 text-[13px]", tab === value && "text-background")}
									>
										{t(`downloads.detail.tab.${value}`)}
									</Tabs.Trigger>
								))}
							</Tabs.List>
							<Tabs.Content value={tab} className="min-h-0 flex-1 overflow-y-auto px-1 pb-3">
								{renderTab(torrent)}
							</Tabs.Content>
						</Tabs>
						<Footer className="flex-row items-center justify-between gap-3 px-1">
							<Button
								type="button"
								variant="ghost"
								className="-ms-3 h-9 rounded-full px-3 text-[13px] text-destructive"
								disabled={busy}
								onClick={(): void => commands.remove(torrent.id)}
							>
								{t("downloads.menu.remove")}
							</Button>
							<div className="flex gap-2">
								{torrent.completedAt !== null && !isHeld(torrent, state) && (
									<Button type="button" variant="outline" className={BUTTON} onClick={(): void => commands.openFolder(torrent.id)}>
										<FolderOpenIcon weight="fill" />
										{t("downloads.menu.folder")}
									</Button>
								)}
								{opens && (
									<Button type="button" variant="outline" className={BUTTON} onClick={(): void => commands.watchNow(torrent.id, opens)}>
										{opens === "read" ? <BookOpenIcon weight="fill" /> : <PlayIcon weight="fill" />}
										{t(`downloads.menu.${opens}`)}
									</Button>
								)}
								{isHeld(torrent, state) && (
									<Button type="button" disabled={busy} className={BUTTON} onClick={(): void => commands.checkAgain(torrent.id)}>
										<ShieldCheckIcon weight="fill" />
										{t("downloads.held.again")}
									</Button>
								)}
								{canPause(state) && (
									<Button
										type="button"
										disabled={busy}
										className={BUTTON}
										variant={state === "queued" ? "outline" : "default"}
										onClick={(): void => commands.pause(torrent.id)}
									>
										<PauseIcon weight="fill" />
										{t("downloads.row.pause")}
									</Button>
								)}
								{state === "queued" && (
									<Button type="button" className={BUTTON} disabled={busy} onClick={(): void => commands.startNow(torrent.id)}>
										<PlayIcon weight="fill" />
										{t("downloads.menu.startNow")}
									</Button>
								)}
								{canResume(torrent, state) && (
									<Button type="button" className={BUTTON} disabled={busy} onClick={(): void => commands.resume(torrent.id)}>
										<PlayIcon weight="fill" />
										{t(state === "error" ? "downloads.row.retry" : "downloads.row.resume")}
									</Button>
								)}
							</div>
						</Footer>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
