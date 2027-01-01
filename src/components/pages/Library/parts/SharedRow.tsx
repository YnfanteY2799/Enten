import { cn, formatSpeed } from "@/utils/functions/helpers.ts";
import { useTransfersStore } from "@/stores/transfersStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { sentWords } from "@/utils/functions/sentWords.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { shelfPath } from "../utils/shelf.ts";
import ShelfPicture from "./ShelfPicture.tsx";
import { Link } from "react-router";
import CopyLink from "./CopyLink.tsx";

import type { LibraryItem, LibraryShare } from "@/api/Library/index.ts";
import type { ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";

type SharedRowProps = {
	item: LibraryItem;
	share: LibraryShare;
	/** It was stopped here just now. */
	stopped: boolean;
	busy: boolean;
	onStop: () => void;
	onAgain: () => void;
};

/** Who takes it now, in words. */
function nowText({ stopped, paused, people }: { stopped: boolean; paused: boolean; people: number }, t: IntlState["t"]): string {
	if (stopped) return t("library.shared.ended");
	if (paused) return t("library.shared.paused");
	return people === 0 ? t("library.shared.quiet") : t("library.shared.people", { count: people });
}

/** How it goes now, how fast, and how much others got. */
function ShareState({ share, stopped }: Pick<SharedRowProps, "share" | "stopped">): ReactNode {
	// Hooks
	const { t, locale } = useIntl();
	const torrent = useTransfersStore((state) => state.torrents.find(({ id }) => id === share.torrentId));
	const stats = useTransfersStore((state) => state.stats[share.torrentId]);

	// Constants
	const { made, paused, fileIds } = share;
	const people = stats?.peers ?? 0;
	const sent = sentWords(torrent, stats, locale, t);
	const live = !paused && !stopped && (stats?.uploadBps ?? 0) > 0;

	return (
		<p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] tabular-nums">
			<span aria-hidden className={cn("size-1.5 rounded-full", paused || stopped ? "bg-foreground/35" : "bg-primary")} />
			<span className="font-medium">{nowText({ stopped, paused, people }, t)}</span>
			{live && <span>{`↑ ${formatSpeed(stats?.uploadBps ?? 0)}`}</span>}
			{sent && <span className="text-muted-foreground">{sent}</span>}
			{!stopped && <span className="text-muted-foreground">{t(made ? "library.shared.made" : "library.shared.original", { count: fileIds.length })}</span>}
		</p>
	);
}

/**
 * One thing you share: which series, whether it is your own link or the torrent it came from, how it goes now, how much others got, and *Stop*. One that is
 * stopped has *Share again* in the same place, so the focus stays on it.
 *
 * @example
 * ```tsx
 * <SharedRow item={item} share={share} stopped={false} busy={busy} onStop={stop} onAgain={again} />
 * ```
 */
export default function SharedRow({ item, share, stopped, busy, onStop, onAgain }: SharedRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title } = item;
	const { name } = share;

	return (
		<li data-shared={share.torrentId} className="flex items-center gap-3 border-b border-border/60 py-3.5 last:border-0 max-sm:flex-wrap">
			<ShelfPicture item={item} className="h-18 w-12 shrink-0 rounded-[8px]" />
			<div className="min-w-0 flex-1">
				<Link to={shelfPath(item)} className={cn(FOCUS_RING, "block truncate rounded-sm text-[15px] font-semibold underline-offset-4 hover:underline")}>
					{title}
				</Link>
				<p title={name} className="truncate text-[13px] text-muted-foreground">
					{name}
				</p>
				<ShareState share={share} stopped={stopped} />
			</div>
			{!stopped && <CopyLink torrentId={share.torrentId} name={title} />}
			<button
				type="button"
				data-stop-share={!stopped}
				disabled={busy}
				onClick={stopped ? onAgain : onStop}
				aria-label={t(stopped ? "library.shared.again.label" : "library.shared.stop.label", { name: title })}
				className={cn(
					FOCUS_RING,
					"h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition disabled:opacity-45",
					stopped ? "border border-foreground/30 hover:bg-foreground/5" : "bg-foreground text-background hover:opacity-88",
				)}
			>
				{t(stopped ? "library.shared.again" : "library.shared.stop")}
			</button>
		</li>
	);
}
