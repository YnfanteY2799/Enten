import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import {
	ArrowsClockwiseIcon,
	ArrowsLeftRightIcon,
	DownloadSimpleIcon,
	PlugsConnectedIcon,
	CheckCircleIcon,
	HardDrivesIcon,
	WarningIcon,
} from "@phosphor-icons/react";

import type { NoticeKind, SidebarNotice } from "@/types/common.ts";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

const KIND_ICON: Readonly<Record<NoticeKind, Icon>> = {
	reconnect: ArrowsClockwiseIcon,
	conflict: ArrowsLeftRightIcon,
	update: ArrowsClockwiseIcon,
	grabbed: DownloadSimpleIcon,
	completed: CheckCircleIcon,
	source: PlugsConnectedIcon,
	disk: HardDrivesIcon,
	nothing: WarningIcon,
};

function tileClass(kind: NoticeKind): string {
	if (kind === "conflict" || kind === "nothing" || kind === "disk") return "bg-amber-500/12 text-amber-700 dark:text-amber-300";
	if (kind === "source") return "bg-red-500/10 text-red-600 dark:text-red-300";
	return "bg-primary/10 text-primary";
}

type NotificationRowProps = { notice: SidebarNotice; onGo: () => void };

/**
 * One event in the notifications panel: kind tile, title with an unread dot, body and time.
 * ponytail: RC-12 shows a poster thumbnail for series events; Enten has no art yet, so every row uses its kind tile.
 *
 * @example
 * ```tsx
 * <NotificationRow notice={notice} onGo={(): void => go(notice)} />
 * ```
 */
export default function NotificationRow({ notice, onGo }: NotificationRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const KindIcon = KIND_ICON[notice.kind];

	return (
		<button
			type="button"
			onClick={onGo}
			aria-label={`${t(`session.notices.kind.${notice.kind}`)}: ${notice.title}`}
			className={cn("flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left hover:bg-foreground/4 focus-visible:bg-foreground/4", FOCUS_RING)}
		>
			{/* Kind icon + colour — F36: status never by colour alone. */}
			<span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", tileClass(notice.kind))} aria-hidden>
				<KindIcon className="size-4.5" />
			</span>
			<span className="min-w-0 flex-1">
				<span className="flex items-baseline gap-2">
					<span className={cn("truncate text-[13.5px]", notice.read ? "font-medium" : "font-semibold")}>{notice.title}</span>
					{!notice.read && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
				</span>
				<span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{notice.body}</span>
			</span>
			<span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums">{notice.at}</span>
		</button>
	);
}
