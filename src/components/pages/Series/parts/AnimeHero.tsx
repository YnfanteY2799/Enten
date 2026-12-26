import SeriesCover from "./SeriesCover.tsx";
import { seasonText } from "../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Countdown from "./Countdown.tsx";
import HeroFacts from "./HeroFacts.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * The top of an anime's page: the cover, the title in the open on its key art, what to do next, and the next episode counting down.
 *
 * @example
 * ```tsx
 * <AnimeHero page={page} actions={<PrimaryAction page={page} />} />
 * ```
 */
export default function AnimeHero({ page, actions }: { page: SeriesPageModel; actions: ReactNode }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { series } = page.detail;
	const { title, titleNative, format, studio, nextAiring } = series;
	const eyebrow = [format && t("library.format", { format }), seasonText(series, t), studio].filter(Boolean).join(" · ");

	return (
		<header className="flex min-h-128 flex-wrap items-end gap-8 pt-16 max-lg:min-h-0 max-lg:gap-6 max-lg:pt-8">
			<SeriesCover series={series} className="h-73.5 w-49 rounded-[18px] max-lg:h-52 max-lg:w-35" />
			<div className="flex min-w-72 flex-1 flex-col items-start gap-4">
				<div>
					<p className="text-[12.5px] font-semibold tracking-[0.12em] text-primary uppercase">{eyebrow}</p>
					<h1 className="mt-2.5 max-w-[17ch] font-heading text-[clamp(34px,4.4vw,62px)] leading-[1.02] font-bold tracking-tight text-balance">{title}</h1>
					{titleNative && titleNative !== title && (
						<p lang="ja" className="mt-2.5 font-heading text-[19px] tracking-[0.12em] text-foreground/75">
							{titleNative}
						</p>
					)}
				</div>
				<HeroFacts page={page} />
				<div className="mt-1 flex flex-wrap items-center gap-2.5">{actions}</div>
			</div>
			{nextAiring && <Countdown mode="anime" at={nextAiring.at} unit={nextAiring.unit} className="w-73 max-lg:w-full" />}
		</header>
	);
}
