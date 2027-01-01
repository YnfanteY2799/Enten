import {
	ArchiveIcon,
	ArrowRightIcon,
	CheckCircleIcon,
	FileDashedIcon,
	FileXIcon,
	FolderDashedIcon,
	HardDrivesIcon,
	HourglassLowIcon,
	PlugsIcon,
	ShieldWarningIcon,
	WarningIcon,
	type Icon,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { diskStatus, TORRENT_LISTS_KEY, torrentListOptions } from "@/api/Torrents/index.ts";
import { DIRECT_LISTS_KEY, directListOptions } from "@/api/Direct/index.ts";
import { healthOptions, libraryUnsortedOptions, lostOptions } from "@/api/Library/index.ts";
import { isHeld } from "@/components/pages/Downloads/utils/index.ts";
import { backupTroubleOptions } from "@/api/Backup/index.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { UNSORTED_PATH } from "@/components/pages/Library/utils/unsorted.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { stalledList } from "@/api/Stalled/index.ts";
import WidgetCard from "./WidgetCard.tsx";
import { Link } from "react-router";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type Chore = { key: string; icon: Icon; to: string; names: ReadonlyArray<string>; count: number; tone: "bad" | "calm" };

/** Room and stalled downloads say nothing when they change, so they are asked for again now and then. */
const REFRESH_MS = 60_000;

/**
 * What waits for you anywhere in Enten, each with the page that settles it: files held by the Safety Check, downloads that stopped, stalled
 * or have no room, backups that did not go well, lost and damaged files, files without a series, and sources that stopped answering. With nothing waiting it says so.
 *
 * To add one: a line in `chores`, and `home.widget.todo.*` in both locales.
 *
 * @example
 * ```tsx
 * <WidgetTodo block={block} />
 * ```
 */
export default function WidgetTodo({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { mode } = block;

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const enabled = isTauriRuntime();
	const torrents = useQuery({ ...torrentListOptions(mode), enabled });
	const direct = useQuery({ ...directListOptions(mode), enabled });
	const unsorted = useQuery({ ...libraryUnsortedOptions(mode), enabled });
	const lost = useQuery({ ...lostOptions(mode), enabled });
	const health = useQuery({ ...healthOptions(mode), enabled });
	const sources = useQuery({ ...sourcesListOptions(mode), enabled });
	const backup = useQuery({ ...backupTroubleOptions(), refetchInterval: REFRESH_MS, enabled }).data;
	const disk = useQuery({ queryKey: ["disk-status"], queryFn: diskStatus, refetchInterval: REFRESH_MS, enabled });
	const stalled = useQuery({ queryKey: ["stalled-list"], queryFn: stalledList, refetchInterval: REFRESH_MS, enabled });
	useTauriEvent("enten:torrent-event", () => {
		for (const queryKey of [TORRENT_LISTS_KEY, DIRECT_LISTS_KEY, ["stalled-list"]]) void client.invalidateQueries({ queryKey });
	});

	// Constants
	const rows = torrents.data ?? [];
	const files = direct.data?.transfers ?? [];
	const stopped = [...rows, ...files].filter((row) => row.state === "error");
	const held = stopped.filter((row) => isHeld(row, row.state));
	const failed = stopped.filter((row) => !isHeld(row, row.state));
	const waiting = new Set(disk.data?.waiting);
	const noRoom = rows.filter((row) => waiting.has(row.id));
	const slow = rows.filter((row) => stalled.data?.some((offer) => offer.torrentId === row.id));
	const failing = (sources.data ?? []).filter((source) => source.enabled && source.health === "failing");
	const loose = unsorted.data ?? [];
	const damaged = (health.data?.files ?? []).filter(({ fine }) => !fine);

	const chore = (key: string, icon: Icon, to: string, names: ReadonlyArray<string>, tone: Chore["tone"] = "calm"): Chore => ({
		key,
		icon,
		to,
		names,
		tone,
		count: names.length,
	});
	/** The ones that lose you something first. */
	const chores = [
		chore(
			"held",
			ShieldWarningIcon,
			"/Downloads?tab=quarantine",
			held.map((row) => row.name),
			"bad",
		),
		chore(
			"failed",
			WarningIcon,
			"/Downloads?tab=paused",
			failed.map((row) => row.name),
			"bad",
		),
		chore(
			"backup",
			ArchiveIcon,
			"/Settings?g=general",
			backup ? [backup.kind === "away" && backup.detail ? backup.detail : t("home.widget.todo.backup.failed")] : [],
			"bad",
		),
		chore(
			"room",
			HardDrivesIcon,
			"/Downloads?tab=queued",
			noRoom.map((row) => row.name),
		),
		chore(
			"stalled",
			HourglassLowIcon,
			"/Downloads?stalled=1",
			slow.map((row) => row.name),
		),
		chore(
			"lost",
			FileDashedIcon,
			"/Library?lost=1",
			(lost.data ?? []).map(({ file }) => file.name),
		),
		chore(
			"damaged",
			FileXIcon,
			"/Library?health=1",
			damaged.map(({ file }) => file.name),
		),
		chore(
			"unsorted",
			FolderDashedIcon,
			UNSORTED_PATH,
			loose.map(({ file }) => file.name),
		),
		chore(
			"sources",
			PlugsIcon,
			"/Sources",
			failing.map((source) => source.name),
		),
	].filter(({ count }) => count > 0);
	const settled = [torrents, direct, unsorted, sources].every((query) => !query.isLoading);

	return (
		<WidgetCard block={block}>
			{chores.length > 0 ? (
				<ul className="m-0 -mx-2 grid list-none content-start gap-x-4 p-0 @xl:grid-cols-2">
					{chores.map(({ key, icon: ChoreIcon, to, names, count, tone }) => (
						<li key={key} className="min-w-0">
							<Link
								to={to}
								className={cn(FOCUS_RING, "group/chore flex min-w-0 items-center gap-3 rounded-[14px] px-2 py-2 transition-colors hover:bg-foreground/5")}
							>
								<span
									aria-hidden
									className={cn(
										"grid size-8.5 shrink-0 place-items-center rounded-[11px]",
										tone === "bad" ? "bg-destructive/12 text-destructive" : "bg-primary/12 text-primary",
									)}
								>
									<ChoreIcon weight="duotone" className="size-4.5" />
								</span>
								<span className="min-w-0 flex-1">
									<span className="block text-[13.5px] leading-snug font-semibold text-pretty text-foreground">{t(`home.widget.todo.${key}`, { count })}</span>
									<span title={names[0]} className="block truncate text-[12px] text-muted-foreground">
										{count === 1 ? names[0] : t("home.widget.todo.and", { name: names[0] ?? "", count: count - 1 })}
									</span>
								</span>
								<ArrowRightIcon
									aria-hidden
									weight="bold"
									className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-300 group-hover/chore:translate-x-0.5"
								/>
							</Link>
						</li>
					))}
				</ul>
			) : (
				settled && (
					<div className="my-auto flex items-center gap-3.5">
						<CheckCircleIcon aria-hidden weight="duotone" className="size-10 shrink-0 text-emerald-700 dark:text-emerald-400" />
						<div className="min-w-0">
							<p className="font-heading text-[17px] font-bold">{t("home.widget.todo.none")}</p>
							<p className="text-[13px] text-pretty text-muted-foreground">{t("home.widget.todo.none.say")}</p>
						</div>
					</div>
				)
			)}
		</WidgetCard>
	);
}
