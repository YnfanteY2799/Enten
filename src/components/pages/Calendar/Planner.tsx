import { PLANNER_SHOWN, planStep, type PlannerShown } from "./utils/planner.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { MINUTE } from "@/components/pages/Following/utils/agenda.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { seasonAt } from "@/components/pages/Home/utils/season.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import usePlanner from "./utils/usePlanner.ts";
import { Link } from "react-router";

import PlannerSummary from "./parts/PlannerSummary.tsx";
import PlannerCard from "./parts/PlannerCard.tsx";

import type { SeasonSeries } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

/**
 * Season planner (F74): what starts in this season or the next one, with *Keep*, *Maybe* and *Skip*. What is kept goes to Plan to Watch and is
 * followed. Contract: `docs/reference/trackers-rules.md` §9.
 *
 * Trap: seasons are of anime, so it shows them in either mode.
 *
 * @example
 * ```tsx
 * <Route path="/Calendar/Planner" element={<PlannerPage />} />
 * ```
 */
export default function PlannerPage(): ReactNode {
	// Hooks
	const t = useT();
	const now = useNow(MINUTE);
	const { open, opening } = useOpenSeries();
	const [params, patchParams] = useUrlParams();
	const { main } = useSettingsSlice("trackers").value;
	useAmbientFocus(null, "calm");

	// Constants
	const usual = planStep(now);
	const asked = params.get("season");
	const step = asked === "this" ? 0 : asked === "next" ? 1 : usual;
	const span = seasonAt(now, step);
	const nameOf = (shift: number): string => {
		const { season, year } = seasonAt(now, shift);
		return t(`home.widget.season.${season}`, { year: String(year) });
	};

	// Dependant Hooks
	const planner = usePlanner(span);

	// Constants
	const { series, picks, pick } = planner;
	const shown = PLANNER_SHOWN.find((one) => one === params.get("show")) ?? "all";
	const isOf = (one: SeasonSeries, wanted: PlannerShown): boolean => wanted === "all" || (picks.get(seriesKey(one)) ?? "open") === wanted;
	const list = (series ?? []).filter((one) => isOf(one, shown));

	return (
		<PageShell data-page="planner">
			<PageShell.Item>
				<PageHeader mark="季節計画" title={t("planner.title")} eyebrow={t("planner.eyebrow")} className="flex-wrap gap-y-4">
					<div className="flex flex-wrap items-center gap-3">
						<Link
							to="/Calendar"
							className={cn(
								FOCUS_RING,
								"inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
							)}
						>
							<ArrowLeftIcon aria-hidden weight="bold" className="size-4" />
							{t("nav.calendar")}
						</Link>
						<Segmented<"0" | "1">
							value={step === 0 ? "0" : "1"}
							aria-label={t("planner.season")}
							options={[
								{ value: "0", label: nameOf(0) },
								{ value: "1", label: nameOf(1) },
							]}
							onValueChange={(next): void => patchParams({ season: Number(next) === usual ? null : next === "0" ? "this" : "next" })}
						/>
					</div>
				</PageHeader>
			</PageShell.Item>
			<PageShell.Item className="@container">
				{main === "local" && <EmptyNote>{t("home.widget.season.untold")}</EmptyNote>}
				{main !== "local" && planner.isError && !series && (
					<div className="flex min-h-60 flex-wrap items-center justify-center gap-3">
						<FormError>{t("home.widget.season.failed")}</FormError>
						<Button type="button" variant="outline" disabled={planner.isFetching} onClick={planner.retry} className="h-9 rounded-full px-4 text-[13px]">
							<RefreshIcon busy={planner.isFetching} />
							{t("home.retry")}
						</Button>
					</div>
				)}
				{main !== "local" && !planner.isError && !series && <div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />}
				{main !== "local" && series && (
					<div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_19rem]">
						<PlannerSummary planner={planner} season={nameOf(step)} />
						<div className="min-w-0">
							<Segmented<PlannerShown>
								value={shown}
								aria-label={t("calendar.list")}
								options={PLANNER_SHOWN.map((value) => ({
									value,
									label: `${t(`planner.show.${value}`)} ${String(series.filter((one) => isOf(one, value)).length)}`,
								}))}
								onValueChange={(next): void => patchParams({ show: next === "all" ? null : next })}
								className="max-w-full flex-wrap"
							/>
							{list.length === 0 && (
								<p className="mt-10 text-center text-[14px] text-muted-foreground">{t(series.length === 0 ? "home.widget.season.none" : "planner.empty")}</p>
							)}
							<ul className="m-0 mt-5 grid list-none grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))] gap-4 p-0">
								{list.map((one) => (
									<li key={seriesKey(one)} className="grid min-w-0">
										<PlannerCard
											series={one}
											onPick={pick}
											opening={opening}
											choice={picks.get(seriesKey(one)) ?? null}
											onOpen={(card): void => void open(card, "anime")}
										/>
									</li>
								))}
							</ul>
						</div>
					</div>
				)}
			</PageShell.Item>
		</PageShell>
	);
}
