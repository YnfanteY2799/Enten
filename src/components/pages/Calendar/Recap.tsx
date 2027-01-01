import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { MINUTE } from "@/components/pages/Following/utils/agenda.ts";
import useLibraryEdits from "@/components/pages/Library/utils/useLibraryEdits.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { seasonAt, weekIn } from "@/components/pages/Home/utils/season.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import useFollowFrom from "./utils/useFollowFrom.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import useRecap from "./utils/useRecap.ts";

import CalendarTabs from "./parts/CalendarTabs.tsx";
import RecapSummary from "./parts/RecapSummary.tsx";
import SeasonStep from "./parts/SeasonStep.tsx";
import RecapRow from "./parts/RecapRow.tsx";

import type { ReactNode } from "react";

/** From a year back to the season that goes on. */
const REACH = [-4, 0] as const;
/** From this week on most of a season has ended, and it is the one to look back on. */
const ALMOST_OVER = 12;

/**
 * Season recap (F74): how what was planned and watched of a season went. It opens on the last one that is over. Contract:
 * `docs/reference/trackers-rules.md` §9.
 *
 * Trap: seasons are of anime, so it shows them in either mode, as the planner does.
 *
 * @example
 * ```tsx
 * <Route path="/Calendar/Recap" element={<RecapPage />} />
 * ```
 */
export default function RecapPage(): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const now = useNow(MINUTE);
	const { mode } = useLayout();
	const { edits } = useLibraryEdits("anime");
	const follow = useFollowFrom("anime");
	const { open, opening } = useOpenSeries();
	const [params, patchParams] = useUrlParams();
	useAmbientFocus(null, "calm");

	// Constants
	const usual = weekIn(seasonAt(now), now) >= ALMOST_OVER ? 0 : -1;
	const asked = Number(params.get("step") ?? usual);
	const step = Number.isInteger(asked) && asked >= REACH[0] && asked <= REACH[1] ? asked : usual;
	const span = seasonAt(now, step);
	const season = t(`home.widget.season.${span.season}`, { year: String(span.year) });
	/** The day before the next one starts. */
	const last = intl.formatDate(span.end - 1, { day: "numeric", month: "long" });

	// Dependant Hooks
	const recap = useRecap(span);

	return (
		<PageShell data-page="recap">
			<PageShell.Item>
				<PageHeader mark="回顧" title={t("recap.title")} eyebrow={t("recap.eyebrow")} className="flex-wrap gap-y-4 pb-4">
					<SeasonStep now={now} step={step} reach={REACH} onStep={(next): void => patchParams({ step: next === usual ? null : String(next) })} />
				</PageHeader>
				<CalendarTabs mode={mode} />
			</PageShell.Item>
			<PageShell.Item className="@container">
				{!recap && <div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />}
				{recap && (
					<div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
						<RecapSummary tally={recap.tally} span={span} now={now} />
						{recap.rows.length === 0 && <EmptyNote className="self-start py-16">{t("recap.empty", { season })}</EmptyNote>}
						{recap.rows.length > 0 && (
							<section aria-labelledby="recap-went" className="min-w-0 self-start rounded-3xl border border-border/60 bg-card/70 p-5 pb-2">
								<h2 id="recap-went" className="font-heading text-[21px] font-bold">
									{t("recap.went", { season })}
								</h2>
								<p className="mt-1 text-[13px] text-muted-foreground">{t(step === 0 ? "recap.until" : "recap.since", { when: last })}</p>
								<ul className="m-0 mt-3 list-none p-0">
									{recap.rows.map((row) => (
										<RecapRow
											row={row}
											key={row.key}
											opening={opening}
											onPlan={follow.plan}
											onScore={edits.setScore}
											planning={row.series !== null && follow.busy.has(seriesKey(row.series))}
											onOpen={(card): void => void open(card, "anime")}
										/>
									))}
								</ul>
							</section>
						)}
					</div>
				)}
			</PageShell.Item>
		</PageShell>
	);
}
