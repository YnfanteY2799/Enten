import { canPause, canResume, formatEtaSecs, formatSpeedBps, liveState, progressOf } from "../utils/index.ts";
import type { SafetyBadge } from "@/types/common.ts";
import { formatSizeBytes } from "@/utils/functions/format.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { PauseIcon, PlayIcon, TrashIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type DownloadsRowProps = {
	torrent: Torrent;
	stats: TorrentStats | undefined;
	selected: boolean;
	busy: boolean;
	badge: SafetyBadge;
	onSelect: () => void;
	onOpen: () => void;
	onPause: () => void;
	onResume: () => void;
	onRemove: () => void;
};

function sentenceFor(
	state: ReturnType<typeof liveState>,
	pct: number,
	eta: string | null,
	t: ReturnType<typeof useT>,
): string {
	switch (state) {
		case "downloading":
		case "metadata":
		case "scanning":
			return eta ? t("downloads.row.arrivingEta", { eta }) : t("downloads.row.arriving");
		case "paused":
			return t("downloads.row.resting", { pct });
		case "queued":
			return t("downloads.row.waiting");
		case "seeding":
			return t("downloads.row.sharing");
		case "completed":
			return t("downloads.row.done");
		case "error":
			return t("downloads.row.error");
		default: {
			const _exhaustive: never = state;
			return _exhaustive;
		}
	}
}

/**
 * One queue row: sentence, ink bar, muted stats, pause/resume/remove.
 *
 * @example
 * ```tsx
 * <DownloadsRow torrent={t} stats={s} selected={false} … />
 * ```
 */
export default function DownloadsRow(props: DownloadsRowProps): ReactNode {
	// Props
	const { torrent, stats, selected, busy, badge, onSelect, onOpen, onPause, onResume, onRemove } = props;

	// Hooks
	const t = useT();

	// Constants
	const state = liveState(torrent, stats);
	const { fraction, done, total } = progressOf(torrent, stats);
	const pct = Math.round(fraction * 100);
	const eta = formatEtaSecs(stats?.etaSecs);
	const sentence = sentenceFor(state, pct, eta, t);
	const speed = state === "downloading" || state === "seeding" ? (stats?.downloadBps ?? 0) : 0;
	const peers = stats?.peers ?? 0;
	const showPause = canPause(state);
	const showResume = canResume(state);

	return (
		<li
			className={cn(
				"flex flex-col gap-2 border-b border-border/50 py-3.5 last:border-b-0",
				selected && "rounded-2xl bg-primary/5 px-3 ring-1 ring-primary/25",
			)}
		>
			<button type="button" className="flex w-full flex-col gap-2 text-left" onClick={onSelect} onDoubleClick={onOpen}>
				<div className="flex flex-wrap items-center gap-2">
					<p className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-foreground">{torrent.name}</p>
					{badge !== "unchecked" && <SafetyBadgeChip badge={badge} />}
				</div>
				<p className="text-[13.5px] text-foreground/90">{sentence}</p>
				<div className="h-1.5 overflow-hidden rounded-full bg-muted">
					<div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
				</div>
				<p className="text-[12.5px] text-muted-foreground tabular-nums">
					{pct}%
					<span aria-hidden className="mx-1.5 text-border">
						·
					</span>
					{formatSizeBytes(done)} / {formatSizeBytes(total)}
					{(state === "downloading" || state === "seeding") && (
						<>
							<span aria-hidden className="mx-1.5 text-border">
								·
							</span>
							{formatSpeedBps(speed)}
							<span aria-hidden className="mx-1.5 text-border">
								·
							</span>
							{t("downloads.row.peers", { count: peers })}
						</>
					)}
				</p>
			</button>
			<div className="flex flex-wrap items-center gap-2">
				{showPause && (
					<Button type="button" size="sm" variant="secondary" disabled={busy} className="h-8 rounded-full px-3" onClick={onPause}>
						<PauseIcon weight="bold" className="size-3.5" />
						{t("downloads.row.pause")}
					</Button>
				)}
				{showResume && (
					<Button type="button" size="sm" variant="secondary" disabled={busy} className="h-8 rounded-full px-3" onClick={onResume}>
						<PlayIcon weight="bold" className="size-3.5" />
						{t("downloads.row.resume")}
					</Button>
				)}
				<Button type="button" size="sm" variant="ghost" disabled={busy} className="h-8 rounded-full px-3" onClick={onOpen}>
					{t("downloads.row.details")}
				</Button>
				<Button
					type="button"
					size="sm"
					variant="ghost"
					disabled={busy}
					className="h-8 rounded-full px-3 text-destructive hover:text-destructive"
					onClick={onRemove}
				>
					<TrashIcon weight="bold" className="size-3.5" />
					{t("downloads.row.remove")}
				</Button>
			</div>
		</li>
	);
}
