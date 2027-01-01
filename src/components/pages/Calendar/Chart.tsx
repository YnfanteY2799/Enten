import RuleEditor from "@/components/pages/Following/parts/rule/RuleEditor.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { MINUTE } from "@/components/pages/Following/utils/agenda.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { seasonAt, timeOf } from "@/components/pages/Home/utils/season.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import useFollowFrom from "./utils/useFollowFrom.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useSeason from "./utils/useSeason.ts";

import CalendarTabs from "./parts/CalendarTabs.tsx";
import SeasonStep from "./parts/SeasonStep.tsx";
import ChartCard from "./parts/ChartCard.tsx";

import type { SeasonSeries } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

/** A year back, and as far ahead as trackers know something. */
const REACH = [-4, 2] as const;
/** So many are called popular, when there are twice as many others. */
const POPULAR = 3;

const SORTS = ["awaited", "score", "start"] as const;
type ChartSort = (typeof SORTS)[number];

/** Those that nobody has said it of come last. The list comes with the most awaited first, and stays so between equals. */
function sorted(series: ReadonlyArray<SeasonSeries>, by: ChartSort): ReadonlyArray<SeasonSeries> {
	switch (by) {
		case "score":
			return [...series].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
		case "start":
			return [...series].sort((a, b) => (timeOf(a.starts) ?? Number.MAX_SAFE_INTEGER) - (timeOf(b.starts) ?? Number.MAX_SAFE_INTEGER));
		default:
			return series;
	}
}

/**
 * Seasonal chart (F28): what starts in a season, by how many wait for it, by score or by day, each with *Follow*, *Plan* and its trailer.
 * Contract: `docs/reference/trackers-rules.md` §9.
 *
 * Trap: of manga only AniList says what starts in those three months.
 *
 * @example
 * ```tsx
 * <Route path="/Calendar/Chart" element={<ChartPage />} />
 * ```
 */
export default function ChartPage(): ReactNode {
	// Hooks
	const t = useT();
	const now = useNow(MINUTE);
	const { mode } = useLayout();
	const follow = useFollowFrom(mode);
	const { open, opening } = useOpenSeries();
	const [params, patchParams] = useUrlParams();
	const { main } = useSettingsSlice("trackers").value;
	useAmbientFocus(null, "calm");

	// Constants
	const told = mode === "anime" ? main !== "local" : main === "anilist";
	const asked = Number(params.get("step") ?? 0);
	const step = Number.isInteger(asked) && asked >= REACH[0] && asked <= REACH[1] ? asked : 0;

	// Dependant Hooks
	const { query, series, followed } = useSeason({ mode, span: seasonAt(now, step), list: "all", enabled: told && isTauriRuntime() });

	// Constants
	const hasScores = series.some(({ score }) => score !== null);
	const wanted = SORTS.find((one) => one === params.get("sort")) ?? "awaited";
	const sort = wanted === "score" && !hasScores ? "awaited" : wanted;
	const popular = new Set(series.length >= POPULAR * 3 ? series.slice(0, POPULAR).map(seriesKey) : []);

	return (
		<PageShell data-page="chart">
			<PageShell.Item>
				<PageHeader mark="季節" title={t("chart.title")} eyebrow={t("chart.eyebrow", { mode })} className="flex-wrap gap-y-4 pb-4">
					<SeasonStep now={now} step={step} reach={REACH} onStep={(next): void => patchParams({ step: next === 0 ? null : String(next) })} />
				</PageHeader>
				<CalendarTabs mode={mode} />
			</PageShell.Item>
			<PageShell.Item className="@container">
				{!told && <EmptyNote>{t("home.widget.season.untold")}</EmptyNote>}
				{told && query.isError && !query.data && (
					<div className="flex min-h-60 flex-wrap items-center justify-center gap-3">
						<FormError>{t("home.widget.season.failed")}</FormError>
						<Button
							type="button"
							variant="outline"
							disabled={query.isFetching}
							onClick={(): void => void query.refetch()}
							className="h-9 rounded-full px-4 text-[13px]"
						>
							<RefreshIcon busy={query.isFetching} />
							{t("home.retry")}
						</Button>
					</div>
				)}
				{told && !query.isError && !query.data && <div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />}
				{told && query.data && series.length === 0 && <EmptyNote>{t("home.widget.season.none")}</EmptyNote>}
				{told && series.length > 0 && (
					<section aria-labelledby="season-shown">
						<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
							<Segmented<ChartSort>
								value={sort}
								aria-label={t("chart.sort")}
								options={SORTS.map((value) => ({ value, label: t(`chart.sort.${value}`), disabled: value === "score" && !hasScores }))}
								onValueChange={(next): void => patchParams({ sort: next === "awaited" ? null : next })}
								className="max-w-full flex-wrap"
							/>
							<p className="text-[13px] text-muted-foreground tabular-nums">{t("calendar.season.count", { count: series.length })}</p>
						</div>
						<ul className="m-0 mt-5 grid list-none grid-cols-[repeat(auto-fill,minmax(min(9.5rem,100%),1fr))] gap-x-4 gap-y-7 p-0 @3xl:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
							{sorted(series, sort).map((one) => (
								<li key={seriesKey(one)} className="min-w-0">
									<ChartCard
										mode={mode}
										series={one}
										follow={follow}
										opening={opening}
										popular={popular.has(seriesKey(one))}
										followed={followed.has(seriesKey(one))}
										onOpen={(card): void => void open(card, mode)}
									/>
								</li>
							))}
						</ul>
					</section>
				)}
			</PageShell.Item>
			{follow.edited && <RuleEditor mode={mode} open={follow.isOpen} edited={follow.edited} onClose={follow.close} key={follow.edited.seriesId} />}
		</PageShell>
	);
}
