import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { ArrowsLeftRightIcon, SealCheckIcon } from "@phosphor-icons/react";
import { formatAge, formatUnitTag } from "@/components/pages/Search/utils/index.ts";
import LanguageBadges from "@/components/pages/Search/parts/LanguageBadges.tsx";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { formatSizeBytes, cn } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { GetReleaseButton } from "./ReleaseRow.tsx";
import { isPack } from "../utils/releases.ts";
import { CARD, PILL } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Comparison } from "../utils/useComparison.ts";
import type { Release } from "../utils/releases.ts";
import type { ReactNode } from "react";

type CompareReleasesProps = { page: SeriesPageModel; comparison: Comparison };

/**
 * *Compare releases side by side* (F164): two or three releases of the picked unit in a table, from what the picker already found.
 *
 * @example
 * ```tsx
 * <CompareReleases page={page} comparison={comparison} />
 * ```
 */
export default function CompareReleases({ page, comparison }: CompareReleasesProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { mode } = page.detail;
	const { open, setOpen, picked } = comparison;
	const top = Math.max(...picked.map(({ hit }) => hit.seeders ?? 0));
	const nothing = "–";

	const rows: ReadonlyArray<{ name: string; value: (release: Release) => ReactNode }> = [
		{ name: "group", value: ({ parsed }) => parsed.group ?? nothing },
		{
			name: "holds",
			value: (release) => (isPack(release) ? (formatUnitTag(release.parsed, mode, t) ?? t("series.releases.pack")) : t("series.compare.one", { mode })),
		},
		{
			name: "quality",
			value: ({ parsed, hit }) =>
				mode === "manga"
					? t(`series.quality.${/digital/i.test(hit.title) ? "digital" : "scan"}`)
					: [parsed.source, parsed.resolution && `${parsed.resolution.replace(/p$/, "")}p`].filter(Boolean).join(" ") || nothing,
		},
		{ name: "size", value: ({ hit }) => (hit.sizeBytes === null ? nothing : formatSizeBytes(hit.sizeBytes)) },
		...(mode === "anime"
			? [
					{ name: "video", value: ({ parsed }: Release): ReactNode => parsed.videoCodec ?? nothing },
					{ name: "audio", value: ({ parsed }: Release): ReactNode => parsed.audio ?? nothing },
				]
			: []),
		{
			name: "languages",
			value: ({ parsed }) =>
				parsed.languages ? (
					<span className="flex flex-wrap gap-1">
						<LanguageBadges languages={parsed.languages} />
					</span>
				) : (
					(parsed.subsLang ?? nothing)
				),
		},
		{
			name: "seeders",
			value: ({ hit }) => (
				<span className={cn("tabular-nums", hit.seeders === top && top > 0 && "font-semibold text-emerald-700 dark:text-emerald-400")}>
					{hit.seeders === null ? nothing : intl.formatNumber(hit.seeders)}
				</span>
			),
		},
		{ name: "age", value: ({ hit }) => formatAge(hit.publishedUnix, Date.now() / 1000) ?? nothing },
		{
			name: "trust",
			value: ({ hit }) =>
				hit.trusted ? (
					<span className="inline-flex items-center gap-1.5">
						<SealCheckIcon aria-hidden weight="fill" className="size-4 text-primary" />
						{t("search.row.trusted")}
					</span>
				) : (
					nothing
				),
		},
	];

	// Functions
	/** Why there is no table: the picker is still asking, could not, found fewer than two, or fewer than two are picked. */
	function why(): string {
		if (page.releasesState === "asking") return t("series.releases.asking");
		if (page.releasesState === "failed") return t("series.releases.failed");
		return t(page.releases.length < 2 ? "series.compare.few" : "series.compare.pick");
	}

	return (
		<div className="flex flex-col items-start gap-3">
			<button
				type="button"
				aria-expanded={open}
				onClick={(): void => setOpen(!open)}
				className={cn(FOCUS_RING, PILL, "h-10 px-4", open && "border-primary/50 bg-primary/10")}
			>
				<ArrowsLeftRightIcon aria-hidden weight="bold" className="size-4" />
				{t("series.compare")}
			</button>
			<AnimatePresence initial={false}>
				{open && (
					<m.div
						animate={{ opacity: 1, y: 0 }}
						initial={{ opacity: 0, y: reduce ? 0 : -8 }}
						exit={{ opacity: 0, transition: { duration: 0.12 } }}
						transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
						className={cn(CARD, "w-full overflow-x-auto px-4 py-2")}
					>
						{picked.length < 2 ? (
							<p role="status" className="py-3 text-[14px] text-foreground/80">
								{why()}
							</p>
						) : (
							<table className="w-full border-collapse text-left text-[14px]">
								<caption className="sr-only">{t("series.compare")}</caption>
								<thead>
									<tr>
										<td />
										{picked.map(({ key, hit }) => (
											<th key={key} scope="col" className="min-w-36 px-3 py-2.5 align-top font-semibold">
												<span title={hit.title} className="line-clamp-2 wrap-anywhere">
													{hit.title}
												</span>
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{rows.map((row) => (
										<tr key={row.name} className="border-t border-border/50">
											<th scope="row" className="w-28 py-2.5 pr-3 align-top font-normal text-muted-foreground">
												{t(`series.compare.${row.name}`)}
											</th>
											{picked.map((release) => (
												<td key={release.key} className="px-3 py-2.5 align-top">
													{row.value(release)}
												</td>
											))}
										</tr>
									))}
									<tr className="border-t border-border/50">
										<td />
										{picked.map((release) => (
											<td key={release.key} className="px-3 py-3">
												<GetReleaseButton release={release} get={page.get} label={t("search.row.get")} />
											</td>
										))}
									</tr>
								</tbody>
							</table>
						)}
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
