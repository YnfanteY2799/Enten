import { heroEyebrow } from "../utils/sourcesSummary.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SourcesKoi from "./SourcesKoi.tsx";
import StatusCard from "./StatusCard.tsx";
import HeroTitle from "./HeroTitle.tsx";

import type { SearchAsks, SourceEntry, SourcesSummary } from "../utils/types.ts";
import type { ReactNode } from "react";

type SourcesHeroProps = {
	onSearchAsksChange: (next: SearchAsks) => void;
	sources: ReadonlyArray<SourceEntry>;
	summary: SourcesSummary;
	searchAsks: SearchAsks;
	lastCheck: string;
};

/**
 * Ink hero: a mode-tinted card with koi, a big 源 watermark, one sentence about how the sources are doing, and the live status card beside it.
 *
 * Trap: the paragraph hides on phones (the sentence and the card say enough) and the card drops to a second row below `lg`.
 * The tint is `color-mix` on `--primary`, so a mode flip recolours it with the same 700 ms fade as the rest of the app.
 *
 * @example
 * ```tsx
 * <SourcesHero sources={sources} summary={summary} lastCheck="2 min ago" searchAsks={searchAsks} onSearchAsksChange={setSearchAsks} />
 * ```
 */
export default function SourcesHero({ sources, summary, lastCheck, searchAsks, onSearchAsksChange }: SourcesHeroProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<section className="relative isolate mb-8 overflow-hidden rounded-[28px] border border-border/70 bg-[color-mix(in_oklab,var(--primary)_9%,var(--card))] p-8 max-md:mb-6 max-md:p-5">
			<SourcesKoi />
			<span
				aria-hidden
				className="pointer-events-none absolute -right-4 -bottom-16 -z-10 font-heading text-[300px] leading-none font-bold text-foreground/5 select-none max-md:text-[190px]"
			>
				源
			</span>
			<div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-center gap-8 max-lg:grid-cols-1">
				<div className="min-w-0">
					<div className="text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">{heroEyebrow(summary)}</div>
					<h2 className="mt-3 font-heading text-[42px] leading-[1.1] font-bold text-balance max-md:text-[28px]">
						<HeroTitle summary={summary} />
					</h2>
					<p className="mt-3 max-w-[50ch] text-[15px] leading-relaxed text-muted-foreground max-md:hidden">
						{t("sources.hero.shipNone")}
						{summary.total > 0 &&
							` ${t(searchAsks === "ordered" ? "sources.hero.searchOrdered" : "sources.hero.searchAll")} ${t("sources.hero.lastCheck", { when: lastCheck })}`}
					</p>
				</div>
				<StatusCard sources={sources} summary={summary} searchAsks={searchAsks} onSearchAsksChange={onSearchAsksChange} />
			</div>
		</section>
	);
}
