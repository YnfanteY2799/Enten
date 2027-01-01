import { formatAge, formatUnitTag, qualityTags } from "@/components/pages/Search/utils/index.ts";
import { QualityChoice, type ReleaseGet } from "./ReleaseActions.tsx";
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
import ReleaseButtons from "./ReleaseButtons.tsx";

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

type Look = ReleaseCardProps["look"];

type LookClasses = {
	root: string;
	/** What is beside the print, and in it the words, their first line, the title and the marks. */
	body: string;
	text: string;
	head?: string;
	name: string;
	marks?: string;
	/** Around the buttons. */
	end: string;
	print?: string;
	/** How large the ink dots of the print are. */
	dot?: number;
};

const HOVER = "transition-colors hover:bg-foreground/[0.035]";
const PAPER = cn("h-full min-h-27 overflow-hidden rounded-(--pic,22px) border border-border/60 bg-card/75 dark:bg-card/60", HOVER);
const STUB = "border-r border-dashed border-foreground/20";
const BESIDE = "flex-wrap items-center gap-y-2 py-3 pr-3.5 pl-4";
const UPRIGHT = {
	root: "h-full flex-col gap-3",
	body: "flex-col gap-y-3",
	text: "min-w-0 flex-1 gap-1.5",
	head: "flex-col gap-1.5",
	end: "justify-start",
} as const;

const LOOKS: Record<Look, LookClasses> = {
	card: { root: PAPER, body: BESIDE, text: "min-w-40 flex-1 gap-1", name: "truncate text-[14.5px]", end: "justify-end", print: cn(STUB, "w-19") },
	tall: {
		root: PAPER,
		body: BESIDE,
		text: "min-w-40 flex-1 gap-1",
		name: "line-clamp-2 text-[14.5px] leading-snug",
		end: "justify-end",
		print: cn(STUB, "w-28"),
		dot: 3,
	},
	lead: {
		root: PAPER,
		body: "flex-col justify-center gap-y-5 p-5 @3xl:px-7",
		text: "min-w-0 gap-2",
		head: "flex-col gap-3",
		name: "line-clamp-3 font-heading text-[24px] leading-tight text-balance",
		end: "justify-start",
		print: cn(STUB, "w-2/5 max-w-70"),
		dot: 5,
	},
	row: {
		root: cn("-mx-3 min-h-16 gap-3.5 rounded-2xl p-2", HOVER),
		body: "flex-wrap items-center gap-y-2",
		text: "min-w-40 flex-1 gap-1 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_13rem] @2xl:items-center @2xl:gap-x-5 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)_13rem]",
		name: "truncate text-[14.5px]",
		marks: "@2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 @5xl:col-start-3 @5xl:row-span-1",
		end: "justify-end @2xl:min-w-30",
		print: "w-16 rounded-(--pic,10px) ring-1 ring-foreground/10",
	},
	poster: {
		...UPRIGHT,
		name: "line-clamp-2 text-[14.5px] leading-snug",
		print: "aspect-2/3 w-full rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10",
		dot: 3,
	},
	minimal: {
		...UPRIGHT,
		root: cn(UPRIGHT.root, "border-t-2 border-primary/70 pt-3"),
		name: "line-clamp-3 font-heading text-[17px] leading-tight",
	},
};

/** Beside a choice of quality (`many`) the size comes first: it is what changes with it. */
function factsOf({ release, parsed, sizeBytes }: HomeBlockItem, many: boolean): Array<string | null | undefined> {
	const size = release ? release.sizeBytes : sizeBytes;
	const [quality, ...tags] = qualityTags(parsed);
	const weight = size ? formatSizeBytes(size) : null;
	return (many ? [weight, parsed?.group, ...tags] : [parsed?.group, quality, ...tags, weight]).filter(Boolean);
}

/** What Get says while it works, or why it stopped. */
function ReleaseStatus({ get }: { get: ReleaseGet | undefined }): ReactNode {
	// Constants
	const isError = get?.phase === "error";
	const text = isError ? get.error : get?.phase === "loading" && get.note;

	return (
		text && (
			<p role="status" className={cn("text-[12px] @2xl:col-span-full", isError ? "text-destructive" : "text-muted-foreground")}>
				{text}
			</p>
		)
	);
}

function ReleaseTitle({ item, unit, className }: { item: HomeBlockItem; unit: string | null; className: string }): ReactNode {
	return (
		<>
			{item.release ? (
				<span title={item.release.title} className={className}>
					{item.title}
				</span>
			) : (
				// The link covers the whole ticket; it is named by the title alone.
				<Link to={itemPath(item)} className={cn(FOCUS_RING, className, "rounded-sm after:absolute after:inset-0")}>
					{item.title}
				</Link>
			)}
			{unit && <span className="shrink-0 rounded-md bg-primary/12 px-1.5 text-[12px] font-semibold text-primary tabular-nums">{unit}</span>}
		</>
	);
}

type ReleasePictureProps = {
	item: HomeBlockItem;
	dress: NonNullable<ReleaseCardProps["dress"]>;
	unit: string | null;
	tilt: ReturnType<typeof useTilt>;
};

/** The print of a `poster`, made of something or moving. */
function ReleasePicture({ item, dress: { how, index }, unit, tilt }: ReleasePictureProps): ReactNode {
	// Constants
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

/** What was checked, what the source says about it, who has it, and since when. */
function ReleaseMarks({ mode, item, isHere }: { mode: Mode; item: HomeBlockItem; isHere: boolean }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t, intl } = words;
	const { release } = item;
	const age = release ? formatAge(release.publishedUnix, Math.floor(Date.now() / 1000)) : noteText(item.note, mode, words);
	const badge = item.safetyBadge ?? (release ? "unchecked" : null);
	const seeders = release?.seeders ?? null;

	return (
		<>
			{badge && !isHere && <SafetyBadgeChip badge={badge} />}
			{release?.trusted && (
				<span title={t("search.row.trusted")} className="inline-flex text-emerald-700 dark:text-emerald-300">
					<SealCheckIcon weight="fill" aria-label={t("search.row.trusted")} className="size-3.5" />
				</span>
			)}
			{release?.remake && <span className="rounded-md bg-amber-500/12 px-1.5 font-medium text-amber-800 dark:text-amber-300">{t("search.row.remake")}</span>}
			{seeders !== null && <span>↑ {intl.formatNumber(seeders)}</span>}
			{age && <span>{age}</span>}
		</>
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
export default function ReleaseCard({ mode, item, look, bare = false, dress, get, onVersion, className }: ReleaseCardProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;
	const onDisk = useOnDisk(item.release);
	const tilt = useTilt();

	// Constants
	const { parsed, versions = [] } = item;
	const classes = LOOKS[look];
	const upright = look === "poster" || look === "minimal";
	const unit = formatUnitTag(parsed, mode, t);
	const many = versions.length > 1 && onVersion !== undefined;
	const facts = factsOf(item, many);
	const name = cn("font-semibold text-foreground", classes.name);

	return (
		<div
			{...(dress?.how === "tilt" ? tilt.on : undefined)}
			className={cn("group/card relative flex min-w-0 items-stretch", classes.root, look === "row" && bare && "min-h-14 pl-3", className)}
		>
			{dress && <ReleasePicture item={item} dress={dress} unit={unit} tilt={tilt} />}
			{!bare && !dress && look !== "minimal" && <Print id={printId(item)} dot={classes.dot} className={cn("shrink-0", classes.print)} />}
			<div className={cn("flex min-w-0 flex-1 gap-x-4", classes.body)}>
				<div className={cn("flex flex-col", classes.text)}>
					<div className={cn("flex min-w-0 items-baseline gap-2", classes.head)}>
						<ReleaseTitle item={item} unit={unit} className={name} />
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
					<div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground tabular-nums", classes.marks)}>
						<ReleaseMarks mode={mode} item={item} isHere={Boolean(onDisk)} />
					</div>
					{!onDisk && <ReleaseStatus get={get} />}
				</div>
				{/* As wide in every row, so the columns before it stay level. */}
				<div className={cn("flex shrink-0", classes.end)}>
					<ReleaseButtons item={item} get={get} onDisk={onDisk} named={look === "lead"} />
				</div>
			</div>
		</div>
	);
}
