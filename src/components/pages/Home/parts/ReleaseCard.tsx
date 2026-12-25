import { formatAge, formatUnitTag, qualityTags, type GetPhase } from "@/components/pages/Search/utils/index.ts";
import { CheckIcon, FolderOpenIcon, HardDriveIcon, SealCheckIcon } from "@phosphor-icons/react";
import { revealDownload } from "@/components/pages/Downloads/utils/revealFiles.ts";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { itemPath, noteText, printId } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useOnDisk, { type OnDisk } from "../utils/useOnDisk.ts";
import { Link } from "react-router";
import Print from "./Print.tsx";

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
	/** Another quality of the same release was picked, by the title of its release. */
	onVersion?: (title: string) => void;
	className?: string;
};

const GET_LABEL: Record<GetPhase, string> = {
	idle: "search.row.get",
	confirm: "search.row.get",
	loading: "search.row.getting",
	queued: "search.row.queued",
	error: "search.row.retry",
};

const PILL = cn(
	FOCUS_RING,
	"relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap tabular-nums transition-colors",
);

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
			className="h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold"
		>
			{phase === "queued" && <CheckIcon aria-hidden weight="bold" className="size-3.5" />}
			{t(GET_LABEL[phase])}
		</Button>
	);
}

/** You already have it, or it is on its way: said where Get was, and it opens in Downloads. */
function Yours({ onDisk, title }: { onDisk: OnDisk; title: string }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { state, pct, torrentId } = onDisk;
	const here = state === "here";
	const label = state === "arriving" ? intl.formatNumber(pct / 100, { style: "percent" }) : t(`home.release.${state}`);

	return (
		<Link
			to={`/Downloads?t=${torrentId}`}
			aria-label={`${state === "arriving" ? t("home.release.arriving", { pct }) : label}: ${title}`}
			className={cn(
				PILL,
				"overflow-hidden",
				here ? "bg-primary/12 text-primary hover:bg-primary/20" : "bg-foreground/8 text-foreground hover:bg-foreground/14",
			)}
		>
			{state === "arriving" && (
				<span
					aria-hidden
					className="absolute inset-0 origin-left bg-primary/25 transition-transform duration-1000 ease-linear"
					style={{ transform: `scaleX(${pct / 100})` }}
				/>
			)}
			{here && <HardDriveIcon aria-hidden weight="duotone" className="size-3.5" />}
			<span className="relative">{label}</span>
		</Link>
	);
}

/**
 * A release as a ticket: its dithered print on the stub, the name it was parsed to, and the facts you pick by. One a source lists has *Get*,
 * and a choice of quality when it is listed in several; once it is yours it says so instead. One you already have opens in Downloads, and
 * its folder from the button.
 *
 * Trap: a listed release says *not checked yet* until Get reads it (F31). It never looks as if a check had passed.
 *
 * @example
 * ```tsx
 * <ReleaseCard mode="anime" look="card" item={item} get={{ phase: "idle", error: null, note: null, onGet: get }} />
 * ```
 */
export default function ReleaseCard({ mode, item, look, get, onVersion, className }: ReleaseCardProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;
	const onDisk = useOnDisk(item.release);

	// Constants
	const { release, parsed, torrentId, versions = [] } = item;
	const row = look === "row";
	const unit = formatUnitTag(parsed, mode);
	const seeders = release?.seeders ?? null;
	const age = release ? formatAge(release.publishedUnix, Math.floor(Date.now() / 1000)) : noteText(item.note, mode, words);
	const size = release ? release.sizeBytes : item.sizeBytes;
	const [quality, ...tags] = qualityTags(parsed);
	const many = versions.length > 1 && onVersion !== undefined;
	const weight = size ? formatSizeBytes(size) : null;
	// Beside a choice of quality the size comes first: it is what changes with it.
	const facts = (many ? [weight, parsed?.group, ...tags] : [parsed?.group, quality, ...tags, weight]).filter(Boolean);
	const badge = item.safetyBadge ?? (release ? "unchecked" : null);
	const status = onDisk ? null : get?.phase === "error" ? get.error : get?.phase === "loading" ? get.note : null;

	return (
		<div
			className={cn(
				"group/card relative flex min-w-0 items-stretch",
				row ? "-mx-3 min-h-16 gap-3.5 rounded-2xl p-2" : "min-h-27 overflow-hidden rounded-[22px] border border-border/60 bg-card/75 dark:bg-card/60",
				"transition-colors hover:bg-foreground/[0.035]",
				className,
			)}
		>
			<Print
				id={printId(item)}
				className={cn("shrink-0", row ? "w-16 rounded-[10px] ring-1 ring-foreground/10" : "w-19 border-r border-dashed border-foreground/20")}
			/>
			<div className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2", !row && "py-3 pr-3.5 pl-4")}>
				<div
					className={cn(
						"flex min-w-40 flex-1 flex-col gap-1",
						row && "@5xl:grid @5xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)_13rem] @5xl:items-center @5xl:gap-x-5",
					)}
				>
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
					<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums @5xl:flex-nowrap">
						{many && (
							<fieldset data-looks aria-label={t("home.release.quality")} className="flex gap-0.5 rounded-full bg-foreground/[0.06] p-0.5">
								{versions.map((version) => {
									const on = version.release.title === release?.title;
									return (
										<button
											key={version.release.infohash ?? version.release.title}
											type="button"
											aria-pressed={on}
											onClick={(): void => onVersion(version.release.title)}
											className={cn(
												FOCUS_RING,
												"h-5.5 rounded-full px-2 text-[11.5px] font-semibold transition-colors",
												on ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "hover:text-foreground",
											)}
										>
											{qualityTags(version.parsed)[0]}
										</button>
									);
								})}
							</fieldset>
						)}
						{facts.length > 0 && <span className="min-w-0 truncate">{facts.join(" · ")}</span>}
					</div>
					<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground tabular-nums">
						{badge && !onDisk && <SafetyBadgeChip badge={badge} />}
						{release?.trusted && (
							<span title={t("search.row.trusted")} className="inline-flex text-emerald-700 dark:text-emerald-300">
								<SealCheckIcon weight="fill" aria-label={t("search.row.trusted")} className="size-3.5" />
							</span>
						)}
						{release?.remake && (
							<span className="rounded-md bg-amber-500/12 px-1.5 font-medium text-amber-800 dark:text-amber-300">{t("search.row.remake")}</span>
						)}
						{seeders !== null && <span>↑ {intl.formatNumber(seeders)}</span>}
						{age && <span>{age}</span>}
					</div>
					{status && (
						<p role="status" className={cn("text-[12px] @5xl:col-span-full", get?.phase === "error" ? "text-destructive" : "text-muted-foreground")}>
							{status}
						</p>
					)}
				</div>
				{/* As wide in every row, so the columns before it stay level. */}
				<div className={cn("flex shrink-0 justify-end", row && "@5xl:min-w-30")}>
					{onDisk ? <Yours onDisk={onDisk} title={item.title} /> : release && get && <GetAction item={item} get={get} />}
					{torrentId !== undefined && badge !== "blocked" && (
						<button
							type="button"
							title={t("downloads.menu.folder")}
							aria-label={`${t("downloads.menu.folder")}: ${item.title}`}
							onClick={(): void => void revealDownload(torrentId, t("downloads.folder.missing"))}
							className={cn(PILL, "z-10 w-8 justify-center bg-foreground/8 px-0 text-muted-foreground hover:bg-foreground/15 hover:text-foreground")}
						>
							<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
