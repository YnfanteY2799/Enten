import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { ClockCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import SearchQuickFilters from "./SearchQuickFilters.tsx";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SearchField from "./SearchField.tsx";
import PastedPanel from "./PastedPanel.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import GlideHeight from "./GlideHeight.tsx";
import Fold from "./Fold.tsx";

import type { SearchFilters, SearchHit, SourceAnswer } from "@/api/Search/index.ts";
import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { PastedRun } from "../utils/usePasted.ts";
import type { SearchSort } from "../utils/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SearchHeroProps = {
	mode: Mode;
	query: string;
	busy: boolean;
	disabled: boolean;
	/** A search has run: the hero folds into a tool bar over the results. */
	compact: boolean;
	sources: ReadonlyArray<Source>;
	filters: SearchFilters;
	sort: SearchSort;
	sourceFilter: ReadonlyArray<string>;
	recent: ReadonlyArray<string>;
	answers: ReadonlyArray<SourceAnswer>;
	onFiltersChange: (next: SearchFilters) => void;
	onSourcesChange: (next: Array<string>) => void;
	onSortChange: (sort: SearchSort) => void;
	onRecentForget: (value: string) => void;
	onQueryChange: (value: string) => void;
	onRecentPick: (value: string) => void;
	items: ReadonlyArray<SearchHit>;
	onRecentClear: () => void;
	onSubmit: () => void;
	onClear: () => void;
	/** The box has other words than the search that runs, so Enter starts a new one and does not wait for it. */
	isNew: boolean;
	/** A magnet or a link in the box instead of a search (F188). */
	paste: PastedRun;
	onSearchPasted: () => void;
	/** Filters that differ from the defaults (D-76 *Reset (n)*). */
	activeFilters: number;
	onResetFilters: () => void;
	/** *Save search* (F70), when there are words to save. */
	save?: { saved: boolean; changed: boolean; busy: boolean; onToggle: () => void };
};

/** Recent searches named in the sentence. The chips above it hold the rest. */
const SENTENCE_RECENT = 3;

/** Sources named in the sentence before the rest are counted (*and 15 more*). One more is named rather than counted. */
const NAMED_SOURCES = 3;

/**
 * The koi's water: from a little over the surface (the top of the filters), so a back can break it, down a fixed depth: deep on the open
 * hero, shallow on the bar.
 * Trap: a fixed height per state, not the card's. The pond rebuilds its koi when its height changes, and the card's height moves on every
 * frame of a fold; switching once per state change rebuilds them once.
 */
const KOI_WATER = { over: 20, open: 138, bar: 110 } as const;

/**
 * The columns, the same in both states: the question and the field, then open sky for the sun. The field's column is half the hero, and
 * never under 42rem, so a smaller window keeps a field wide enough to read a long title in. The fold only ever changes heights, never
 * widths, so nothing reflows while it runs and the sun keeps its place.
 */
const COLUMNS = "grid items-start gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,max(42rem,50%))_minmax(0,1fr)]";

const PAD = "px-6 max-md:px-4";

/**
 * The Search hero on the koi pond, built like the Downloads one: a live line on top; the question and the field on the left, open sky on
 * the right; and the filters in the water at the bottom, where the koi swim. How the sources answer (the wait, the lanes, the Test buttons)
 * is a card beside the page (`SourceAnswers`), and where Get starts from is with the filters.
 *
 * The two states of RC-20 (F176) are one card. Searching folds the question and the recent searches away and keeps the field and the
 * filters: a tool bar over the results.
 *
 * Why every change is a height: the columns never move, so the fold is a handful of heights on one curve (`FOLD`), and the card grows and
 * shrinks with them instead of reflowing.
 *
 * @example
 * ```tsx
 * <SearchHero mode="anime" query={q} busy={false} disabled={false} compact={false} sources={sources} filters={f} sort="seeders" sourceFilter={[]}
 *   recent={recent} answers={answers} items={items} onQueryChange={setQ} onSubmit={run} onClear={reset} onFiltersChange={setF}
 *   onSortChange={setSort} onSourcesChange={setSrc} onRecentPick={pick} onRecentForget={forget} onRecentClear={clear} />
 * ```
 */
export default function SearchHero(props: SearchHeroProps): ReactNode {
	const { mode, query, busy, disabled, compact, sources, filters, sort, sourceFilter, recent, answers, items } = props;
	const { onQueryChange, onSubmit, onClear, onFiltersChange, onSortChange, onSourcesChange, onRecentPick, onRecentForget, onRecentClear } = props;
	const { activeFilters, onResetFilters, save, paste, onSearchPasted, isNew } = props;

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const { anchorRef, stage } = useSkyStage();
	const { value: sourceSettings } = useSettingsSlice("sources");

	// Constants
	const pickedIds = new Set(sourceFilter);
	// The sentence and the live line speak of the sources a search asks: the picked ones, or all.
	const enabled = sources.filter((source) => source.enabled && (pickedIds.size === 0 || pickedIds.has(source.id)));
	// A long line of names stops being read: past a few, the sentence names the first ones in Search's order and counts the rest.
	const names =
		enabled.length > NAMED_SOURCES + 1
			? [...enabled.slice(0, NAMED_SOURCES).map((source) => source.name), t("search.hero.more", { count: enabled.length - NAMED_SOURCES })]
			: enabled.map((source) => source.name);
	const lately = recent.slice(0, SENTENCE_RECENT);

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	/** The live line: what the sources are doing right now, in one breath. */
	function status(): string {
		if (enabled.length === 0) return t("search.hero.status.none");
		if (answers.length === 0) return t("search.hero.status.ready", { count: enabled.length });
		const answered = answers.filter((answer) => answer.state === "answered").length;
		// In order, a source the line never reached was not asked.
		const asked = answers.filter((answer) => answer.state !== "skipped").length;
		if (answers.some((answer) => answer.state === "waiting")) return t("search.hero.status.inOrder", { total: answers.length, answered });
		if (answers.some((answer) => answer.state === "asking")) return t("search.hero.status.asking", { total: asked, answered });
		return t("search.hero.status.done", { rows: items.length, answered, total: asked });
	}

	return (
		<InkCard
			glyph="探"
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			pond={stage === null ? undefined : { top: stage.horizon - KOI_WATER.over, height: compact ? KOI_WATER.bar : KOI_WATER.open, surface: KOI_WATER.over }}
			cardClassName="rounded-3xl p-0"
		>
			<InkTextWash />
			<div className="relative py-4">
				{/* The live line, like the Downloads hero's: who is asked and how it is going. */}
				<div className={PAD}>
					<p role="status" className={cn(SMALL_TEXT_WASH, "flex min-w-0 flex-wrap items-baseline gap-x-3 text-[13px] text-foreground/75")}>
						<span className="text-[15px] font-semibold text-foreground">{t("search.hero.label")}</span>
						<span className="tabular-nums">{status()}</span>
					</p>
				</div>

				<div className={`${PAD} ${COLUMNS} pt-3`}>
					<div ref={anchorRef} className="flex min-w-0 flex-col">
						<Fold open={!compact}>
							<div className="pb-4">
								<GlideHeight>
									<InkHeroCopy slim titleAs="h2" descriptionOnMobile title={t(mode === "anime" ? "search.hero.title.anime" : "search.hero.title.manga")}>
										{names.length > 0
											? t(sourceSettings.searchMode === "ordered" ? "search.hero.bodyOrdered" : "search.hero.body", {
													sources: intl.formatList(names, { type: "conjunction" }),
												})
											: t("search.hero.bodyNoSources")}
									</InkHeroCopy>
								</GlideHeight>
							</div>
						</Fold>
						<SearchField
							query={query}
							busy={busy && !isNew}
							disabled={disabled}
							onQueryChange={onQueryChange}
							onSubmit={onSubmit}
							onClear={onClear}
							action={paste.pasted === null ? undefined : t(paste.pasted.kind === "series" ? "search.pasted.openShort" : "search.pasted.addShort")}
						/>
						<Fold open={paste.pasted !== null}>
							<div className="pt-3">
								<GlideHeight>
									<PastedPanel paste={paste} onSearchName={onSearchPasted} />
								</GlideHeight>
							</div>
						</Fold>
					</div>
				</div>

				{/* Across the whole card and not only the field's column: they fit on one line there. */}
				<Fold open={!compact && recent.length > 0}>
					<GlideHeight>
						<div className={`${PAD} flex flex-wrap items-center gap-x-6 gap-y-1.5 pt-3`}>
							<div className="flex flex-wrap items-center gap-2">
								<span className="mr-1 flex items-center gap-1.5 text-[13px] text-foreground/75">
									<ClockCounterClockwiseIcon aria-hidden weight="bold" className="size-3.5" />
									{t("search.recent.label")}
								</span>
								{recent.map((item) => (
									<span key={item} className="inline-flex h-8 items-center rounded-full border border-border/80 bg-card/80 text-[13px]">
										<button
											type="button"
											onClick={(): void => onRecentPick(item)}
											className="h-full rounded-l-full pr-2 pl-3.5 text-foreground hover:text-primary"
										>
											{item}
										</button>
										<button
											type="button"
											onClick={(): void => onRecentForget(item)}
											aria-label={t("search.recent.forget", { query: item })}
											className="grid h-full place-items-center rounded-r-full pr-3 pl-1 text-muted-foreground hover:text-foreground"
										>
											<XIcon aria-hidden weight="bold" className="size-3" />
										</button>
									</span>
								))}
								<button type="button" onClick={onRecentClear} className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">
									{t("search.recent.clear")}
								</button>
							</div>
							{lately.length > 0 && (
								<p className={cn(SMALL_TEXT_WASH, "text-[14px] leading-relaxed text-muted-foreground")}>
									{t("search.recent.lead")}{" "}
									{lately.map((item, index) => (
										<span key={item}>
											{index > 0 && (index === lately.length - 1 ? ` ${t("search.recent.and")} ` : ", ")}
											<button
												type="button"
												onClick={(): void => onRecentPick(item)}
												className="font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary"
											>
												{item}
											</button>
										</span>
									))}
									.
								</p>
							)}
						</div>
					</GlideHeight>
				</Fold>

				{/* The water: the filters, the same two rows in both states, so the fold never reshapes them. */}
				<Fold open={!disabled}>
					<div data-sky-water className={`${PAD} pt-5`}>
						<GlideHeight>
							<SearchQuickFilters
								mode={mode}
								sort={sort}
								filters={filters}
								sources={sources}
								sourceFilter={sourceFilter}
								onChange={onFiltersChange}
								onSortChange={onSortChange}
								onSourcesChange={onSourcesChange}
								activeCount={activeFilters}
								onReset={onResetFilters}
								save={save}
							/>
						</GlideHeight>
					</div>
				</Fold>
			</div>
		</InkCard>
	);
}
