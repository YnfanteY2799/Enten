import { formatAge, formatUnitTag, qualityTags } from "@/components/pages/Search/utils/index.ts";
import { FolderAction, GetAction, QualityChoice, Yours, type ReleaseGet } from "./ReleaseActions.tsx";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { itemPath, itemTime, noteText, printId } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { SealCheckIcon } from "@phosphor-icons/react";
import useOnDisk from "../utils/useOnDisk.ts";
import { Link } from "react-router";
import { PHOTO_PAPER } from "../utils/looks.ts";
import SeasonPicture from "./SeasonPicture.tsx";
import StampPicture from "./StampPicture.tsx";
import FoilPicture from "./FoilPicture.tsx";
import TiltPicture from "./TiltPicture.tsx";
import useTilt from "../utils/useTilt.ts";
import Print from "./Print.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ReleaseCardProps = {
	mode: Mode;
	item: HomeBlockItem;
	/**
	 * `row` is a line of a list, `lead` the large one of a feature, `tall` one of two beside it: they fill the height they are given.
	 * `poster` stands upright under its print, and `minimal` has none.
	 */
	look: "card" | "row" | "lead" | "tall" | "poster" | "minimal";
	/** A row without its print. */
	bare?: boolean;
	/** What the print of a `poster` is made of or does, and its place in the section. */
	dress?: { how: "tilt" | "foil" | "season" | "stamp" | "photo"; index: number };
	/** For a release a source lists. A finished download has none: it opens Downloads. */
	get?: ReleaseGet;
	/** Another quality of the same release was picked, by the title of its release. */
	onVersion?: (title: string) => void;
	className?: string;
};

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
export default function ReleaseCard({ mode, item, look, bare = false, dress, get, onVersion, className }: ReleaseCardProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;
	const onDisk = useOnDisk(item.release);
	const tilt = useTilt();

	// Constants
	const { release, parsed, torrentId, versions = [] } = item;
	const row = look === "row";
	const lead = look === "lead";
	const poster = look === "poster";
	const unit = formatUnitTag(parsed, mode, t);
	const upright = poster || look === "minimal";

	const paper = !row && !upright;
	const seeders = release?.seeders ?? null;
	const age = release ? formatAge(release.publishedUnix, Math.floor(Date.now() / 1000)) : noteText(item.note, mode, words);
	const size = release ? release.sizeBytes : item.sizeBytes;
	const [quality, ...tags] = qualityTags(parsed);
	const many = versions.length > 1 && onVersion !== undefined;
	const weight = size ? formatSizeBytes(size) : null;
	// Beside a choice of quality the size comes first: it is what changes with it.
	const facts = (many ? [weight, parsed?.group, ...tags] : [parsed?.group, quality, ...tags, weight]).filter(Boolean);
	const badge = item.safetyBadge ?? (release ? "unchecked" : null);
	const name = cn(
		"font-semibold text-foreground",
		lead && "line-clamp-3 font-heading text-[24px] leading-tight text-balance",
		look === "minimal" && "line-clamp-3 font-heading text-[17px] leading-tight",
		(poster || look === "tall") && "line-clamp-2 text-[14.5px] leading-snug",
		(row || look === "card") && "truncate text-[14.5px]",
	);
	const status = onDisk ? null : get?.phase === "error" ? get.error : get?.phase === "loading" ? get.note : null;

	// Functions
	function picture({ how, index }: NonNullable<typeof dress>): ReactNode {
		const print = <Print id={printId(item)} dot={3} className="aspect-2/3 w-full" />;
		switch (how) {
			case "tilt":
				return <TiltPicture tilt={tilt}>{print}</TiltPicture>;
			case "foil":
				return <FoilPicture index={index}>{print}</FoilPicture>;
			case "season":
				return <SeasonPicture index={index}>{print}</SeasonPicture>;
			case "stamp":
				return (
					<StampPicture at={itemTime(item)} value={unit}>
						<Print id={printId(item)} dot={3} className="size-full" />
					</StampPicture>
				);
			case "photo":
				return (
					<span aria-hidden className={cn(PHOTO_PAPER, "block p-2 pb-8", index % 2 === 0 ? "-rotate-1" : "rotate-[0.8deg]")}>
						<Print id={printId(item)} dot={3} className="aspect-4/5 w-full ring-1 ring-black/15" />
					</span>
				);
		}
	}

	return (
		<div
			{...(dress?.how === "tilt" ? tilt.on : undefined)}
			className={cn(
				"group/card relative flex min-w-0 items-stretch",
				row && "-mx-3 min-h-16 gap-3.5 rounded-2xl p-2",
				row && bare && "min-h-14 pl-3",
				paper && "h-full min-h-27 overflow-hidden rounded-(--pic,22px) border border-border/60 bg-card/75 dark:bg-card/60",
				upright ? "h-full flex-col gap-3" : "transition-colors hover:bg-foreground/[0.035]",
				look === "minimal" && "border-t-2 border-primary/70 pt-3",
				className,
			)}
		>
			{dress && picture(dress)}
			{!bare && !dress && look !== "minimal" && (
				<Print
					id={printId(item)}
					dot={lead ? 5 : poster || look === "tall" ? 3 : undefined}
					className={cn(
						"shrink-0",
						row && "w-16 rounded-(--pic,10px) ring-1 ring-foreground/10",
						paper && "border-r border-dashed border-foreground/20",
						look === "card" && "w-19",
						look === "tall" && "w-28",
						lead && "w-2/5 max-w-70",
						poster && "aspect-2/3 w-full rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10",
					)}
				/>
			)}
			<div
				className={cn(
					"flex min-w-0 flex-1 gap-x-4",
					lead && "flex-col justify-center gap-y-5 p-5 @3xl:px-7",
					upright && "flex-col gap-y-3",
					!lead && !upright && "flex-wrap items-center gap-y-2",
					paper && !lead && "py-3 pr-3.5 pl-4",
				)}
			>
				<div
					className={cn(
						"flex flex-col",
						lead ? "min-w-0 gap-2" : "flex-1 gap-1",
						upright ? "min-w-0 gap-1.5" : !lead && "min-w-40",
						row && "@2xl:grid @2xl:grid-cols-[minmax(0,1fr)_13rem] @2xl:items-center @2xl:gap-x-5 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)_13rem]",
					)}
				>
					<div className={cn("flex min-w-0 items-baseline gap-2", lead && "flex-col gap-3", upright && "flex-col gap-1.5")}>
						{release ? (
							<span title={release.title} className={name}>
								{item.title}
							</span>
						) : (
							// The link covers the whole ticket; it is named by the title alone.
							<Link to={itemPath(item)} className={cn(FOCUS_RING, name, "rounded-sm after:absolute after:inset-0")}>
								{item.title}
							</Link>
						)}
						{unit && <span className="shrink-0 rounded-md bg-primary/12 px-1.5 text-[12px] font-semibold text-primary tabular-nums">{unit}</span>}
					</div>
					<div
						className={cn(
							"flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums",
							!upright && "@2xl:flex-nowrap",
						)}
					>
						{many && <QualityChoice small={upright} item={item} onPick={onVersion} />}
						{facts.length > 0 && <span className={cn("min-w-0", upright ? "line-clamp-2" : "truncate")}>{facts.join(" · ")}</span>}
					</div>
					<div
						className={cn(
							"flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground tabular-nums",
							row && "@2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 @5xl:col-start-3 @5xl:row-span-1",
						)}
					>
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
						<p role="status" className={cn("text-[12px] @2xl:col-span-full", get?.phase === "error" ? "text-destructive" : "text-muted-foreground")}>
							{status}
						</p>
					)}
				</div>
				{/* As wide in every row, so the columns before it stay level. */}
				<div className={cn("flex shrink-0", lead || upright ? "justify-start" : "justify-end", row && "@2xl:min-w-30")}>
					{onDisk ? <Yours onDisk={onDisk} title={item.title} /> : release && get && <GetAction item={item} get={get} />}
					{torrentId !== undefined && badge !== "blocked" && <FolderAction named={lead} torrentId={torrentId} title={item.title} />}
				</div>
			</div>
		</div>
	);
}
