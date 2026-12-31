import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useKaomoji from "@/utils/hooks/useKaomoji.ts";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type NothingFoundProps = {
	mode: Mode;
	query: string;
	/** Filters are on: the way out is to loosen them, not to start over (D-76). */
	filtered: boolean;
	onLookInOther: () => void;
	onResetFilters: () => void;
	/** Only some sources were asked: *Ask all sources* comes first, and keeps the other filters. */
	onAskAll?: () => void;
	onClear: () => void;
};

const BUTTON = "inline-flex h-10 items-center rounded-full border px-4 text-[14px] font-medium transition-colors";

/**
 * Zero results (RC-11, D-76) on a calm koi pond: what was not found, in which mode, and the ways out.
 * Anime and manga live apart, so the first way out is the other mode. With filters on, *Reset filters* comes first instead,
 * and *Ask all sources* when only some were asked.
 * The face is new on every search (F117); filtered and plain zero results keep their own faces.
 *
 * @example
 * ```tsx
 * <NothingFound mode="anime" query="zzz" filtered={false} onLookInOther={swap} onResetFilters={reset} onClear={clear} />
 * ```
 */
export default function NothingFound({ mode, query, filtered, onLookInOther, onResetFilters, onAskAll, onClear }: NothingFoundProps): ReactNode {
	// Hooks
	const t = useT();
	const face = useKaomoji(filtered ? "search-filtered" : "search-nothing", filtered ? SEARCH_FACES.filtered : SEARCH_FACES.nothing);

	return (
		<InkCard scene="calm" koi koiPalette="auto" cardClassName="rounded-[28px] px-8 py-10 max-md:px-5">
			<div className="flex max-w-[36rem] flex-col gap-3">
				<p data-kaomoji aria-hidden="true" className="font-mono text-[28px] leading-none whitespace-nowrap text-primary select-none">
					{face}
				</p>
				<h2 className="font-heading text-[26px] leading-tight font-semibold text-foreground">
					{filtered ? t("search.nothing.filtered") : t(`search.nothing.title.${mode}`, { query })}
				</h2>
				<p className="text-[14.5px] leading-relaxed text-foreground/75">
					{t(onAskAll ? "search.nothing.pickedHint" : filtered ? "search.nothing.filteredHint" : "search.nothing.hint")}
				</p>
				<div className="mt-2 flex flex-wrap gap-2">
					{onAskAll ? (
						<button type="button" onClick={onAskAll} className={`${BUTTON} border-primary/40 bg-primary text-primary-foreground hover:bg-primary/90`}>
							{t("search.sources.askAll")}
						</button>
					) : filtered ? (
						<button type="button" onClick={onResetFilters} className={`${BUTTON} border-primary/40 bg-primary text-primary-foreground hover:bg-primary/90`}>
							{t("search.nothing.reset")}
						</button>
					) : (
						<button type="button" onClick={onLookInOther} className={`${BUTTON} border-primary/40 bg-primary text-primary-foreground hover:bg-primary/90`}>
							{t(mode === "anime" ? "search.nothing.lookManga" : "search.nothing.lookAnime")}
						</button>
					)}
					<button type="button" onClick={onClear} className={`${BUTTON} border-border/80 bg-card/70 text-foreground hover:border-border`}>
						{t("search.nothing.clear")}
					</button>
				</div>
			</div>
		</InkCard>
	);
}
