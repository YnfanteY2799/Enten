import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import { ClockCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import SearchQuickFilters from "./SearchQuickFilters.tsx";
import useSkyStage from "../utils/useSkyStage.ts";
import useSourceAnswers from "../utils/useSourceAnswers.ts";
import SourceAnswers from "./SourceAnswers.tsx";
import AnswerStats from "./AnswerStats.tsx";
import GetFromSwitch from "./GetFromSwitch.tsx";
import SearchField from "./SearchField.tsx";
import PlanToWatch from "./PlanToWatch.tsx";
import SearchSky from "./SearchSky.tsx";
import Fold from "./Fold.tsx";

import type { SearchFilters, SearchHit, SourceAnswer } from "@/api/Search/index.ts";
import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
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
	health: ReadonlyArray<SourceHealthSnapshot>;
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
	startedAt: number | null;
	onSubmit: () => void;
	onClear: () => void;
	/** Filters that differ from the defaults (D-76 *Reset (n)*). */
	activeFilters: number;
	onResetFilters: () => void;
	/** *Save search* (F70), when there is a searched query to save. */
	save?: { saved: boolean; busy: boolean; onToggle: () => void };
};

/** Recent searches named in the sentence. The chips above it hold the rest. */
const SENTENCE_RECENT = 3;

/**
 * The koi's water: from a little over the surface (the top of the answer lanes), so a back can break it, down a fixed depth: deep on the
 * open hero, shallow on the bar.
 * Trap: a fixed height per state, not the card's. The pond rebuilds its koi when its height changes, and the card's height moves on every
 * frame of a fold; switching once per state change rebuilds them once.
 */
const KOI_WATER = { over: 20, open: 156, bar: 110 } as const;

/**
 * The columns, the same in both states: the question and the field, open sky for the sun, the figures. The fold only ever changes heights,
 * never widths, so nothing reflows while it runs and the sun keeps its place between them.
 */
const COLUMNS = "grid items-start gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)_auto]";

const PAD = "px-6 max-md:px-4";

/**
 * The Search hero on the koi pond, built like the Downloads one: a live line on top; the question and the field on the left, the sky in
 * the middle and two figures on the right; then how each source answers, one lane per source across the water like the Downloads river;
 * and the filters in the deep water at the bottom.
 *
 * The two states of RC-20 (F176) are one card. Searching folds the question, the recent searches and Plan to Watch away and keeps the
 * field, the figures, the lanes and the filters: a tool bar that still shows every source answering.
 *
 * Why every change is a height: the columns never move, so the fold is a handful of heights on one curve (`FOLD`), and the card grows and
 * shrinks with them instead of reflowing.
 *
 * @example
 * ```tsx
 * <SearchHero mode="anime" query={q} busy={false} disabled={false} compact={false} sources={sources} health={health} filters={f} sort="seeders" sourceFilter={[]}
 *   recent={recent} answers={answers} startedAt={t0} items={items} onQueryChange={setQ} onSubmit={run} onClear={reset} onFiltersChange={setF}
 *   onSortChange={setSort} onSourcesChange={setSrc} onRecentPick={pick} onRecentForget={forget} onRecentClear={clear} />
 * ```
 */
export default function SearchHero(props: SearchHeroProps): ReactNode {
	const { mode, query, busy, disabled, compact, sources, health, filters, sort, sourceFilter, recent, answers, startedAt, items } = props;
	const { onQueryChange, onSubmit, onClear, onFiltersChange, onSortChange, onSourcesChange, onRecentPick, onRecentForget, onRecentClear } = props;
	const { activeFilters, onResetFilters, save } = props;

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const { anchorRef, stage } = useSkyStage();
	const view = useSourceAnswers({ sources, health, answers, startedAt, items });

	// Constants
	const enabled = sources.filter((source) => source.enabled);
	const names = enabled.map((source) => source.name);
	const lately = recent.slice(0, SENTENCE_RECENT);

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <SearchSky sky={sky} dark={dark} stage={stage} />;
	}

	/** The live line: what the sources are doing right now, in one breath. */
	function status(): string {
		if (enabled.length === 0) return t("search.hero.status.none");
		if (answers.length === 0) return t("search.hero.status.ready", { count: enabled.length });
		const answered = answers.filter((answer) => answer.state === "answered").length;
		if (answers.some((answer) => answer.state === "asking")) return t("search.hero.status.asking", { total: answers.length, answered });
		return t("search.hero.status.done", { rows: items.length, answered, total: answers.length });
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
			<div className="relative pt-5 pb-5">
				{/* The live line, like the Downloads hero's: who is asked and how it is going, with where Get starts from. */}
				<div className={`${PAD} flex flex-wrap items-center justify-between gap-x-6 gap-y-2`}>
					<p role="status" className={cn(SMALL_TEXT_WASH, "flex min-w-0 flex-wrap items-baseline gap-x-3 text-[13px] text-foreground/75")}>
						<span className="text-[15px] font-semibold text-foreground">{t("search.hero.label")}</span>
						<span className="tabular-nums">{status()}</span>
					</p>
					{!disabled && <GetFromSwitch />}
				</div>

				<div className={`${PAD} ${COLUMNS} pt-5`}>
					<div ref={anchorRef} className="flex min-w-0 flex-col">
						<Fold open={!compact}>
							<div className="pb-6">
								<InkHeroCopy titleAs="h2" descriptionOnMobile title={t(mode === "anime" ? "search.hero.title.anime" : "search.hero.title.manga")}>
									{names.length > 0 ? t("search.hero.body", { sources: intl.formatList(names, { type: "conjunction" }) }) : t("search.hero.bodyNoSources")}
								</InkHeroCopy>
							</div>
						</Fold>
						<SearchField query={query} busy={busy} disabled={disabled} onQueryChange={onQueryChange} onSubmit={onSubmit} onClear={onClear} />
						<Fold open={!compact && recent.length > 0}>
							<div className="flex flex-col gap-3 pt-4">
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
									<button
										type="button"
										onClick={onRecentClear}
										className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
									>
										{t("search.recent.clear")}
									</button>
								</div>
								{lately.length > 0 && (
									<p className="text-[14px] leading-relaxed text-muted-foreground">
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
						</Fold>
					</div>

					{!disabled && (
						<div data-sky-aside className="flex min-w-0 flex-col lg:col-start-3 lg:max-w-64">
							<AnswerStats view={view} />
							<Fold open={!compact}>
								<PlanToWatch mode={mode} variant="line" className="pt-4" />
							</Fold>
						</div>
					)}
				</div>

				{/* The water's surface: every source's lane across the card, where the koi swim. */}
				{!disabled && (
					<div data-sky-water className={`${PAD} pt-7`}>
						<SourceAnswers view={view} compact={compact} />
					</div>
				)}

				{/* The deep water: the filters, the same two rows in both states, so the fold never reshapes them. */}
				{!disabled && (
					<div className={`${PAD} pt-5`}>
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
					</div>
				)}
			</div>
		</InkCard>
	);
}
