import { heroEyebrow, type SearchAsks, type SourceEntry, type SourcesSummary } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import StatusCard from "./StatusCard.tsx";
import HeroTitle from "./HeroTitle.tsx";

import type { ReactNode } from "react";
import InkHero from "@/components/ui/animated/cards/ink/index.tsx";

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
		<InkHero
			eyebrow={heroEyebrow(summary)}
			glyph="源"
			title={<HeroTitle summary={summary} />}
			aside={<StatusCard sources={sources} summary={summary} searchAsks={searchAsks} onSearchAsksChange={onSearchAsksChange} />}
		>
			{t("sources.hero.shipNone")}
			{summary.total > 0 &&
				` ${t(searchAsks === "ordered" ? "sources.hero.searchOrdered" : "sources.hero.searchAll")} ${t("sources.hero.lastCheck", { when: lastCheck })}`}
		</InkHero>
	);
}
