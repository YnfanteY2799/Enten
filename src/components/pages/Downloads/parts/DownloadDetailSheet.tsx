import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { fileBadge, formatEtaSecs, formatSpeedBps, liveState, progressOf } from "../utils/index.ts";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { FileReport, SafetyReport } from "@/api/Safety/index.ts";
import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type DownloadDetailSheetProps = {
	torrent: Torrent | null;
	stats: TorrentStats | undefined;
	report: SafetyReport | null;
	busy: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onToggleFile: (index: number, selected: boolean) => void;
	onPause: () => void;
	onResume: () => void;
	onRemove: () => void;
};

function reportForFile(report: SafetyReport | null, index: number): FileReport | undefined {
	return report?.files.find((file) => file.index === index);
}

/**
 * Right sheet: peers/speeds, file checkboxes with Safety reasons, remove.
 *
 * Trap: piece bitmap is not in the engine stats payload — fileProgress bars stand in.
 *
 * @example
 * ```tsx
 * <DownloadDetailSheet torrent={row} stats={s} report={r} … />
 * ```
 */
export default function DownloadDetailSheet(props: DownloadDetailSheetProps): ReactNode {
	// Props
	const { torrent, stats, report, busy, error, onOpenChange, onToggleFile, onPause, onResume, onRemove } = props;

	// Hooks
	const t = useT();

	// Constants
	const open = torrent !== null;
	const state = torrent ? liveState(torrent, stats) : "queued";
	const { fraction } = torrent ? progressOf(torrent, stats) : { fraction: 0 };
	const eta = formatEtaSecs(stats?.etaSecs);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				{torrent && (
					<>
						<Header>
							<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{torrent.name}</Title>
							<Description className="mt-2 text-[13.5px] text-muted-foreground">
								{t(`downloads.state.${state}`)}
								{eta ? ` · ${t("downloads.detail.eta", { eta })}` : ""}
							</Description>
						</Header>
						<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 pb-3">
							<section className="rounded-2xl border border-border/70 bg-card/60 p-4">
								<div className="grid grid-cols-2 gap-3 text-[13px] tabular-nums sm:grid-cols-4">
									<div>
										<p className="text-[11px] text-muted-foreground uppercase">{t("downloads.detail.progress")}</p>
										<p className="mt-1 font-medium">{Math.round(fraction * 100)}%</p>
									</div>
									<div>
										<p className="text-[11px] text-muted-foreground uppercase">{t("downloads.detail.down")}</p>
										<p className="mt-1 font-medium">{formatSpeedBps(stats?.downloadBps ?? 0)}</p>
									</div>
									<div>
										<p className="text-[11px] text-muted-foreground uppercase">{t("downloads.detail.up")}</p>
										<p className="mt-1 font-medium">{formatSpeedBps(stats?.uploadBps ?? 0)}</p>
									</div>
									<div>
										<p className="text-[11px] text-muted-foreground uppercase">{t("downloads.detail.peers")}</p>
										<p className="mt-1 font-medium">
											{stats?.peers ?? 0} / {stats?.seeds ?? 0}
										</p>
									</div>
								</div>
								{torrent.error && (
									<p role="alert" className="mt-3 text-[12.5px] text-destructive">
										{torrent.error}
									</p>
								)}
							</section>
							<section className="flex flex-col gap-2">
								<h3 className="text-[13px] font-semibold">{t("downloads.detail.files")}</h3>
								<ul className="flex flex-col gap-2">
									{torrent.files.map((file, fileIndex) => {
										const fileReport = reportForFile(report, file.index);
										const badge = fileBadge(fileReport, report !== null);
										const progress = stats?.fileProgress[fileIndex] ?? (file.selected ? torrent.doneBytes : 0);
										const filePct = file.sizeBytes > 0 ? Math.min(100, Math.round((progress / file.sizeBytes) * 100)) : 0;
										const locked = fileReport?.decision === "block";
										return (
											<li key={file.index} className="rounded-xl border border-border/60 px-3 py-2.5">
												<label className={cn("flex items-start gap-3", locked && "opacity-60")}>
													<input
														type="checkbox"
														className="mt-1 size-4 rounded border-border"
														checked={file.selected}
														disabled={busy || locked}
														onChange={(event): void => onToggleFile(file.index, event.target.checked)}
													/>
													<span className="min-w-0 flex-1">
														<span className="flex flex-wrap items-center gap-2">
															<span className="truncate text-[13.5px] font-medium">{file.path}</span>
															<SafetyBadgeChip badge={badge} />
														</span>
														<span className="mt-1 block text-[12px] text-muted-foreground tabular-nums">
															{formatSizeBytes(file.sizeBytes)} · {filePct}%
														</span>
														{fileReport?.reason && (
															<span className="mt-1 block text-[12px] text-amber-800 dark:text-amber-200/90">
																{t("downloads.detail.reason", { reason: fileReport.reason })}
															</span>
														)}
														<span className="mt-2 block h-1 overflow-hidden rounded-full bg-muted">
															<span className="block h-full rounded-full bg-primary/80" style={{ width: `${filePct}%` }} />
														</span>
													</span>
												</label>
											</li>
										);
									})}
								</ul>
							</section>
							{error && (
								<p role="alert" className="text-[12.5px] text-destructive">
									{error}
								</p>
							)}
						</div>
						<Footer className="items-center justify-between gap-3">
							<Button type="button" variant="ghost" className="rounded-full px-3 text-destructive" disabled={busy} onClick={onRemove}>
								{t("downloads.row.remove")}
							</Button>
							<div className="flex gap-2">
								{(state === "downloading" || state === "seeding" || state === "metadata" || state === "scanning") && (
									<Button type="button" variant="secondary" className="rounded-full" disabled={busy} onClick={onPause}>
										{t("downloads.row.pause")}
									</Button>
								)}
								{(state === "paused" || state === "queued" || state === "error") && (
									<Button type="button" variant="secondary" className="rounded-full" disabled={busy} onClick={onResume}>
										{t("downloads.row.resume")}
									</Button>
								)}
								<Button type="button" className="rounded-full" onClick={(): void => onOpenChange(false)}>
									{t("downloads.detail.close")}
								</Button>
							</div>
						</Footer>
					</>
				)}
			</Content>
		</Dialog>
	);
}
