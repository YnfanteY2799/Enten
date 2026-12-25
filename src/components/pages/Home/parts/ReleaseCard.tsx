import { formatAge, formatUnitTag, qualityTags, type GetPhase } from "@/components/pages/Search/utils/index.ts";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import SeriesTile from "@/components/pages/Downloads/parts/SeriesTile.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { itemKey, itemPath, noteText } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { CheckIcon } from "@phosphor-icons/react";
import { Link } from "react-router";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

export type ReleaseGet = { phase: GetPhase; error: string | null; note: string | null; onGet: () => void };

type ReleaseCardProps = {
	mode: Mode;
	item: HomeBlockItem;
	/** `row` is a line of a list. */
	look: "card" | "row";
	/** For a release a source lists. A finished download has none: it opens Downloads. */
	get?: ReleaseGet;
	className?: string;
};

const GET_LABEL: Record<GetPhase, string> = {
	idle: "search.row.get",
	confirm: "search.row.get",
	loading: "search.row.getting",
	queued: "search.row.queued",
	error: "search.row.retry",
};

function GetAction({ item, get }: { item: HomeBlockItem; get: ReleaseGet }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { phase, onGet } = get;
	const linked = Boolean(item.release?.magnet || item.release?.torrentUrl);

	return (
		<Button
			size="sm"
			type="button"
			onClick={onGet}
			variant={phase === "queued" ? "secondary" : "outline"}
			disabled={!linked || phase === "loading" || phase === "queued"}
			aria-label={`${t(GET_LABEL[phase])}: ${item.release?.title ?? item.title}`}
			className="h-8 shrink-0 rounded-full px-3.5 font-semibold"
		>
			{phase === "queued" && <CheckIcon aria-hidden weight="bold" className="size-3.5" />}
			{t(GET_LABEL[phase])}
		</Button>
	);
}

/**
 * A release as a ticket: its dithered print, the name it was parsed to, and the facts you pick by. One a source lists has *Get*; one you
 * already have opens in Downloads.
 *
 * Trap: a listed release says *not checked yet* until Get reads it (F31). It never looks as if a check had passed.
 *
 * @example
 * ```tsx
 * <ReleaseCard mode="anime" look="card" item={item} get={{ phase: "idle", error: null, note: null, onGet: get }} />
 * ```
 */
export default function ReleaseCard({ mode, item, look, get, className }: ReleaseCardProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { intl } = words;

	// Constants
	const { release, parsed } = item;
	const row = look === "row";
	const unit = formatUnitTag(parsed, mode);
	const seeders = release?.seeders ?? null;
	const age = release ? formatAge(release.publishedUnix, Math.floor(Date.now() / 1000)) : noteText(item.note, mode, words);
	const size = release ? release.sizeBytes : item.sizeBytes;
	const facts = [parsed?.group, ...qualityTags(parsed), size ? formatSizeBytes(size) : null].filter(Boolean);
	const badge = item.safetyBadge ?? (release ? "unchecked" : null);
	const status = get?.phase === "error" ? get.error : get?.phase === "loading" ? get.note : null;

	return (
		<div
			className={cn(
				"group/card relative flex min-w-0 items-center gap-4",
				row ? "-mx-2 rounded-2xl px-2 py-3" : "rounded-[22px] border border-border/60 bg-card/75 p-3.5 dark:bg-card/60",
				!release && "transition-colors hover:bg-foreground/[0.035]",
				className,
			)}
		>
			<SeriesTile id={itemKey(item)} size={row ? "wide" : "md"} />
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<div className="flex min-w-0 items-baseline gap-2">
					{release ? (
						<span title={release.title} className="truncate text-[14.5px] font-semibold text-foreground">
							{item.title}
						</span>
					) : (
						// The link covers the whole ticket; it is named by the title alone.
						<Link
							to={itemPath(item)}
							className={cn(FOCUS_RING, "truncate rounded-sm text-[14.5px] font-semibold text-foreground after:absolute after:inset-0")}
						>
							{item.title}
						</Link>
					)}
					{unit && <span className="shrink-0 rounded-md bg-primary/12 px-1.5 text-[12px] font-semibold text-primary tabular-nums">{unit}</span>}
				</div>
				{facts.length > 0 && <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">{facts.join(" · ")}</p>}
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground tabular-nums">
					{badge && <SafetyBadgeChip badge={badge} />}
					{seeders !== null && <span>↑ {intl.formatNumber(seeders)}</span>}
					{age && <span>{age}</span>}
				</div>
				{status && (
					<p role="status" className={cn("text-[12px]", get?.phase === "error" ? "text-destructive" : "text-muted-foreground")}>
						{status}
					</p>
				)}
			</div>
			{release && get && <GetAction item={item} get={get} />}
		</div>
	);
}
