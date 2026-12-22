import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { ClockCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import InkHero from "@/components/ui/cards/ink/index.tsx";
import SearchQuickFilters from "./SearchQuickFilters.tsx";
import useSkyStage from "../utils/useSkyStage.ts";
import SourceAnswers from "./SourceAnswers.tsx";
import SmoothHeight from "./SmoothHeight.tsx";
import SearchField from "./SearchField.tsx";
import PlanToWatch from "./PlanToWatch.tsx";
import SearchSky from "./SearchSky.tsx";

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
 * The koi's water: from a little over the sky's still surface, so a back can break it, down a fixed depth: deep on the open hero,
 * shallow on the bar.
 * Trap: a fixed height per state, not the card's. The pond rebuilds its koi when its height changes, and the card's height moves on every
 * frame of a fold; switching once per state change rebuilds them once.
 */
const KOI_WATER = { over: 36, open: 156, bar: 92 } as const;

/**
 * The Search hero on the koi pond, in the two states of RC-20 (F176). Open: the question, which sources are asked, the search field,
 * the filter panel and recent searches, with Plan to Watch and the chart of how each source answers beside them. Searching: a living bar,
 * the full-width field and the one-row filter strip, still on its dithered sky and pond (the plain RC bar, given the Downloads hero's life).
 *
 * Behind it, a dithered sky like the Downloads hero's: the hour's sun or moon in the open pond between the two columns, over still water.
 * The fold between the states eases: the title folds, the side column narrows to nothing, the field widens, every height change glides.
 *
 * Why the fixed columns: on a wide window an even split leaves the chart a long empty card. The text keeps a reading width, the chart a
 * card's width, and the open pond between them is where the sun stands and the koi swim.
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
	const reduced = Boolean(useReducedMotion());
	const { anchorRef, stage } = useSkyStage();

	// Constants
	const names = sources.filter((source) => source.enabled).map((source) => source.name);
	const lately = recent.slice(0, SENTENCE_RECENT);
	const fold = reduced ? { duration: 0 } : { duration: 0.4, ease: MOTION_EASE_SMOOTH };

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <SearchSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		<InkHero
			glyph="探"
			titleAs="h2"
			descriptionOnMobile
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			collapsed={compact}
			renderSky={renderSky}
			pond={stage === null ? undefined : { top: stage.horizon - KOI_WATER.over, height: compact ? KOI_WATER.bar : KOI_WATER.open, surface: KOI_WATER.over }}
			// The fold snaps the columns once and fades what changed. Easing the widths reflowed the filters, the chart and the
			// sky on every frame, which read as the page stretching while it searched.
			gridClassName={cn(
				"items-start",
				compact ? "gap-0 lg:grid-cols-[minmax(0,1fr)_0rem]" : "lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_30rem]",
			)}
			eyebrow={t("search.hero.eyebrow")}
			title={t(mode === "anime" ? "search.hero.title.anime" : "search.hero.title.manga")}
			aside={
				disabled
					? undefined
					: // No exit: its column is gone the moment the hero folds, so it leaves with it.
						!compact && (
							<m.div
								key="side"
								data-sky-aside
								initial={reduced ? false : { opacity: 0, y: 10 }}
								animate={{ opacity: 1, y: 0 }}
								transition={fold}
								className="flex w-full min-w-0 flex-col gap-4"
							>
								<PlanToWatch mode={mode} variant="teaser" />
								<SmoothHeight>
									<SourceAnswers sources={sources} health={health} answers={answers} startedAt={startedAt} items={items} compact={false} />
								</SmoothHeight>
							</m.div>
						)
			}
			body={
				<div ref={anchorRef} className={compact ? "max-w-full" : "max-w-200"}>
					<SmoothHeight>
						<div className="flex flex-col gap-4">
							<SearchField query={query} busy={busy} disabled={disabled} onQueryChange={onQueryChange} onSubmit={onSubmit} onClear={onClear} />
							{!disabled && (
								// Two rows open, one strip folded: the new shape fades in rather than reflowing in place.
								<m.div key={compact ? "strip" : "panel"} initial={reduced ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={fold}>
									<SearchQuickFilters
										mode={mode}
										sort={sort}
										filters={filters}
										sources={sources}
										sourceFilter={sourceFilter}
										onChange={onFiltersChange}
										onSortChange={onSortChange}
										onSourcesChange={onSourcesChange}
										strip={compact}
										activeCount={activeFilters}
										onReset={onResetFilters}
										save={save}
									/>
								</m.div>
							)}
							<AnimatePresence initial={false}>
								{!compact && recent.length > 0 && (
									<m.div
										key="recent"
										initial={{ height: 0, opacity: 0 }}
										animate={{ height: "auto", opacity: 1 }}
										exit={{ height: 0, opacity: 0 }}
										transition={fold}
										className="-mt-4 overflow-clip [overflow-clip-margin:12px]"
									>
										<div className="flex flex-col gap-4 pt-4">
											<div className="flex flex-wrap items-center gap-2">
												<span className="mr-1 flex items-center gap-1.5 text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">
													<ClockCounterClockwiseIcon aria-hidden weight="bold" className="size-3.5" />
													{t("search.recent.label")}
												</span>
												{recent.map((item) => (
													<span key={item} className="inline-flex h-9 items-center rounded-full border border-border/80 bg-card/80 text-[13.5px]">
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
									</m.div>
								)}
							</AnimatePresence>
						</div>
					</SmoothHeight>
				</div>
			}
		>
			{names.length > 0 ? t("search.hero.body", { sources: intl.formatList(names, { type: "conjunction" }) }) : t("search.hero.bodyNoSources")}
		</InkHero>
	);
}
