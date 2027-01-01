import { BookmarkSimpleIcon, CheckIcon, DownloadSimpleIcon, PlusIcon, type Icon } from "@phosphor-icons/react";
import { itemKey, wasFound, type Found } from "../utils/shown.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { FollowFrom } from "../utils/useFollowFrom.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { GetNow } from "../utils/useGetNow.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** What the buttons of an entry do. */
export type EntryWork = { mode: Mode; now: number; found: Found; follow: FollowFrom; get: GetNow };

type EntryToolsProps = EntryWork & {
	series: SeriesCard;
	/** `null`: a series of the season, with no episode of its own to download. */
	item: CalendarItem | null;
	followed: boolean;
	className?: string;
};

type ToolProps = { tool: string; label: string; icon: Icon; busy: boolean; pressed?: boolean; onClick: () => void };

const ROUND = "grid size-7 shrink-0 place-items-center rounded-full ring-1";
const LIT = "bg-primary text-primary-foreground ring-transparent";

function Tool({ tool, label, icon: Glyph, busy, pressed, onClick }: ToolProps): ReactNode {
	return (
		<button
			type="button"
			title={label}
			data-tool={tool}
			aria-busy={busy}
			onClick={onClick}
			aria-label={label}
			aria-pressed={pressed}
			className={cn(
				FOCUS_RING,
				ROUND,
				"cursor-pointer transition-colors aria-busy:cursor-progress aria-busy:opacity-70",
				pressed ? LIT : "bg-card/92 text-foreground ring-foreground/15 hover:bg-card hover:text-primary",
			)}
		>
			<Glyph aria-hidden weight="bold" className="size-3.5" />
		</button>
	);
}

/**
 * The round buttons on an entry: *Follow*, *Plan* while it is not followed, and *Download* once the episode is out and a source has it.
 *
 * @example
 * ```tsx
 * <EntryTools mode="anime" now={now} found={found} follow={follow} get={get} series={item.series} item={item} followed={item.followed} />
 * ```
 */
export default function EntryTools({ mode, now, found, follow, get, series, item, followed, className }: EntryToolsProps): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Constants
	const { title: name } = series;
	const isChanging = follow.busy.has(seriesKey(series));
	const plan = followed ? null : follow.planOf(series);
	const canGet = item !== null && item.next.at <= now && (item.state === "waiting" || item.state === "expected") && wasFound(item, found);

	return (
		<div data-tools className={cn("flex flex-wrap justify-end gap-1", className)}>
			<Tool
				tool="follow"
				busy={isChanging}
				pressed={followed}
				icon={followed ? CheckIcon : PlusIcon}
				label={t(followed ? "calendar.tool.unfollow" : "calendar.tool.follow", { name })}
				onClick={(): void => (followed ? follow.unfollow(series) : follow.follow(series, item?.next ?? null))}
			/>
			{plan === "free" && (
				<Tool
					tool="plan"
					busy={isChanging}
					icon={BookmarkSimpleIcon}
					onClick={(): void => follow.plan(series)}
					label={t("calendar.tool.plan", { name, status: t("library.status.planning", { mode }) })}
				/>
			)}
			{plan === "planned" && (
				<span role="img" title={t("library.status.planning", { mode })} aria-label={t("library.status.planning", { mode })} className={cn(ROUND, LIT)}>
					<BookmarkSimpleIcon aria-hidden weight="fill" className="size-3.5" />
				</span>
			)}
			{canGet && (
				<Tool
					tool="get"
					icon={DownloadSimpleIcon}
					busy={get.busy.has(itemKey(item))}
					onClick={(): void => get.start(item)}
					label={t("calendar.tool.get", { name, unit: t("series.unit", { kind: item.next.kind, n: item.next.number ?? 0 }) })}
				/>
			)}
		</div>
	);
}
