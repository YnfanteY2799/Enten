import { ArrowUpIcon, ColumnsPlusRightIcon, DownloadSimpleIcon, SealCheckIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { formatAge, formatUnitTag, qualityTags } from "@/components/pages/Search/utils/index.ts";
import LanguageBadges from "@/components/pages/Search/parts/LanguageBadges.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { isPack, type Release } from "../utils/releases.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";

import type { SearchGet } from "@/components/pages/Search/utils/useSearchGet.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ReleaseRowProps = {
	mode: Mode;
	release: Release;
	get: SearchGet;
	/** The first of the list. */
	best?: boolean;
	/** The most seeders in the list: the bars are measured against it. */
	most: number;
	/** Set while releases are being compared: whether this one is in the table. */
	comparing?: { on: boolean; toggle: () => void };
};

const TAG = "inline-flex h-5 items-center rounded-md bg-foreground/8 px-1.5 text-[11.5px] font-medium text-foreground/85";

/** Get, and what became of it. */
export function GetReleaseButton({ release, get, label, className }: { release: Release; get: SearchGet; label: string; className?: string }): ReactNode {
	// Hooks
	const { t } = useIntl();

	// Constants
	const { key, hit } = release;
	const phase = get.phases[key] ?? "idle";
	const still = phase === "loading" || phase === "queued";

	return (
		<button
			type="button"
			aria-disabled={still}
			aria-label={`${t(phase === "queued" ? "search.row.queued" : phase === "error" ? "search.row.retry" : "search.row.get")}: ${hit.title}`}
			onClick={(): void => {
				if (!still) void get.start(hit, key);
			}}
			className={cn(
				FOCUS_RING,
				"inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors",
				phase === "queued" ? "bg-primary/12 text-primary" : "bg-foreground/8 hover:bg-foreground/15",
				className,
			)}
		>
			{phase === "loading" ? (
				<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
			) : (
				phase !== "queued" && <DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
			)}
			{phase === "loading" ? t("search.row.getting") : phase === "queued" ? t("search.row.queued") : phase === "error" ? t("search.row.retry") : label}
		</button>
	);
}

/**
 * One release in the picker: its group, what it is, its size, how many share it, and *Get*.
 *
 * @example
 * ```tsx
 * <ReleaseRow mode="anime" release={release} get={page.get} most={1840} best />
 * ```
 */
export default function ReleaseRow({ mode, release, get, best = false, most, comparing }: ReleaseRowProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { hit, parsed, key } = release;
	const { seeders, sizeBytes, trusted, publishedUnix, title } = hit;
	const age = formatAge(publishedUnix, Date.now() / 1000);
	const note = get.errors[key] ?? get.notes[key];
	const digital = mode === "manga" ? (/digital/i.test(title) ? "digital" : "scan") : null;
	const range = formatUnitTag(parsed, mode);

	return (
		<li data-release={key} className="flex flex-col gap-1.5 rounded-[18px] px-3 py-2.5 transition-colors hover:bg-foreground/4">
			<div className="flex items-center gap-2">
				<div className="min-w-0 flex-1">
					<p title={title} className="flex items-center gap-1.5 text-[14.5px] font-semibold">
						<span className="truncate">{parsed.group ?? title}</span>
						{trusted && <SealCheckIcon aria-label={t("search.row.trusted")} weight="fill" className="size-4 shrink-0 text-primary" />}
						{best && (
							<span className="shrink-0 rounded-full bg-primary/15 px-2 text-[10.5px] leading-4.5 font-bold tracking-wide text-primary uppercase">
								{t("series.releases.best")}
							</span>
						)}
					</p>
					<div className="mt-1 flex flex-wrap gap-1">
						{isPack(release) && <span className={cn(TAG, "bg-primary/12 text-primary")}>{range && range !== "Batch" ? range : t("series.releases.pack")}</span>}
						{digital && <span className={TAG}>{t(`series.quality.${digital}`)}</span>}
						{qualityTags(parsed).map((tag) => (
							<span key={tag} className={TAG}>
								{tag}
							</span>
						))}
						<LanguageBadges languages={parsed.languages} />
					</div>
				</div>
				{comparing && (
					<button
						type="button"
						aria-pressed={comparing.on}
						aria-label={t("series.compare.toggle", { name: title })}
						title={t(comparing.on ? "series.compare.out" : "series.compare.in")}
						onClick={comparing.toggle}
						className={cn(
							FOCUS_RING,
							"grid size-9 shrink-0 place-items-center rounded-full",
							comparing.on ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-foreground/8",
						)}
					>
						<ColumnsPlusRightIcon aria-hidden weight={comparing.on ? "fill" : "bold"} className="size-4.5" />
					</button>
				)}
				<GetReleaseButton release={release} get={get} label={t("search.row.get")} />
			</div>
			<div className="flex items-center gap-3 text-[12.5px] text-muted-foreground tabular-nums">
				<span className="w-16 shrink-0">{sizeBytes === null ? "–" : formatSizeBytes(sizeBytes)}</span>
				<span aria-hidden className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/12">
					<span
						className="block size-full origin-left rounded-full bg-emerald-600 dark:bg-emerald-500"
						style={{ transform: `scaleX(${String(most > 0 ? Math.sqrt((seeders ?? 0) / most) : 0)})` }}
					/>
				</span>
				<span
					title={t("series.compare.seeders")}
					className={cn("inline-flex items-center gap-0.5 font-medium", seeders ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}
				>
					<ArrowUpIcon aria-hidden weight="bold" className="size-3" />
					<span className="sr-only">{t("series.compare.seeders")}:</span>
					{seeders === null ? "?" : intl.formatNumber(seeders)}
				</span>
				{age && <span className="w-8 text-right">{age}</span>}
			</div>
			{note && (
				<p role="status" className={cn("text-[12.5px]", get.errors[key] ? "text-destructive" : "text-muted-foreground")}>
					{note}
				</p>
			)}
		</li>
	);
}
