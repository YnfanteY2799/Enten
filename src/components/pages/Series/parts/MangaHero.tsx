import SeriesCover from "./SeriesCover.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import HeroFacts from "./HeroFacts.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/** A vertical title longer than this would run past the book. */
const MOST_VERTICAL = 9;

/**
 * The top of a manga's page: the Japanese title standing beside the first volume as a real book, and how much of it is read.
 *
 * @example
 * ```tsx
 * <MangaHero page={page} actions={<PrimaryAction page={page} />} />
 * ```
 */
export default function MangaHero({ page, actions }: { page: SeriesPageModel; actions: ReactNode }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, units, done } = page;
	const { series, author, counted } = detail;
	const { title, titleNative, format, year } = series;
	const eyebrow = [format && t("library.format", { format }), year !== null && t("series.since", { year })].filter(Boolean).join(" · ");
	const out = units.filter((unit) => unit.state !== "upcoming").length;
	const unread = out - done;
	const upright = titleNative && titleNative !== title && [...titleNative].length <= MOST_VERTICAL;

	return (
		<header className="flex flex-wrap items-center gap-9 pt-14 max-lg:gap-6 max-lg:pt-8">
			{upright && (
				<p lang="ja" className="font-heading text-[52px] leading-[1.24] font-semibold text-foreground/90 [writing-mode:vertical-rl] max-lg:hidden">
					{titleNative}
				</p>
			)}
			{/* The block of pages shows at the right edge, a little shorter than the cover, as on a real tankobon. */}
			<div className="relative me-2 shrink-0">
				<span
					aria-hidden
					className="absolute top-1.5 -right-2 bottom-1.5 w-4 rounded-r-[3px] bg-[repeating-linear-gradient(90deg,#efe9dc_0_1px,#cfc7b6_1px_2px)] shadow-[8px_18px_34px_-14px_rgb(0_0_0/0.6)]"
				/>
				<SeriesCover series={series} className="h-97 w-65 rounded-[4px] rounded-l-[2px] max-lg:h-64 max-lg:w-43" />
				<span aria-hidden className="absolute inset-y-0 left-0 w-3.5 rounded-l-[2px] bg-linear-to-r from-black/35 via-white/15 to-transparent" />
			</div>
			<div className="flex min-w-72 flex-1 flex-col items-start gap-4">
				<div>
					<p className="text-[12.5px] font-semibold tracking-[0.12em] text-primary uppercase">{eyebrow}</p>
					<h1 className="mt-2.5 max-w-[18ch] font-heading text-[clamp(34px,4.2vw,60px)] leading-[1.04] font-bold tracking-tight text-balance">{title}</h1>
					{titleNative && titleNative !== title && !upright && (
						<p lang="ja" className="mt-2 font-heading text-[18px] text-foreground/75">
							{titleNative}
						</p>
					)}
					{author && <p className="mt-2 text-[15.5px] font-medium text-foreground/85">{t("series.by", { author })}</p>}
				</div>
				<HeroFacts page={page} />
				{out > 0 && (
					<div className="w-full max-w-105">
						<p className="flex justify-between gap-3 text-[13px] text-foreground/75 tabular-nums">
							{t("series.read", { kind: counted, done, count: out })}
							{unread > 0 && done > 0 && <span className="font-semibold text-primary">{t("series.unread", { count: unread })}</span>}
						</p>
						<div aria-hidden className="mt-1.5 h-0.75 overflow-hidden rounded-full bg-foreground/12">
							<div className="size-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${String(done / out)})` }} />
						</div>
					</div>
				)}
				<div className="mt-1 flex flex-wrap items-center gap-2.5">{actions}</div>
			</div>
		</header>
	);
}
