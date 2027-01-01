import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import Pager from "@/components/pages/Search/parts/Pager.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { byBest, isPack } from "../utils/releases.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ownedOf } from "../utils/owned.ts";
import { useReducedMotion } from "motion/react";
import useUnitPages from "../utils/useUnitPages.ts";
import type { ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import UnitFilter from "./UnitFilter.tsx";
import UnitOrder from "./UnitOrder.tsx";
import UnitsView from "./UnitsView.tsx";
import ViewPicker from "./ViewPicker.tsx";
import VolumeShelf from "./VolumeShelf.tsx";
import ReleaseRow from "./ReleaseRow.tsx";
import ExtraFiles from "./ExtraFiles.tsx";
import GapStrip from "./GapStrip.tsx";
import MarksBar from "./marks/MarksBar.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit, SeriesDetail } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

type UnitTabsProps = { page: SeriesPageModel; onShare: (file: LibraryFile) => void };
type Tab = "units" | "volumes" | "specials" | "packs" | "extras";

type TabEntry = { value: Tab; label: string; count: number };

function mainLabel({ mode, counted }: SeriesDetail): string {
	if (counted === "volume") return "series.tab.volumes";
	return mode === "anime" ? "series.tab.episodes" : "series.tab.chapters";
}

/** What it is counted in is always there. */
function tabsOf({ detail, units, volumes, specials }: SeriesPageModel, packs: number, t: IntlState["t"]): ReadonlyArray<TabEntry> {
	const others: ReadonlyArray<TabEntry> = [
		{ value: "volumes", label: t("series.tab.volumes"), count: volumes.length },
		{ value: "specials", label: t("series.tab.specials"), count: specials.length },
		{ value: "packs", label: t("series.tab.packs"), count: packs },
		{ value: "extras", label: t("series.tab.extras"), count: detail.extras.length },
	];
	return [{ value: "units", label: t(mainLabel(detail)), count: units.length }, ...others.filter(({ count }) => count > 0)];
}

/** Nobody knows of an episode or chapter, or nobody was asked yet. */
function NoUnits({ mode, asking }: { mode: Mode; asking: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<KaomojiEmpty
			compact
			kind="series-units"
			faces={["(・_・)ノ", "( ˙꒳˙ )?", "(￣▽￣*)ゞ"]}
			line={t(asking ? "series.asking" : "series.units.none", { mode })}
			hint={asking ? undefined : t("series.units.noneHint", { mode })}
		/>
	);
}

/**
 * The episodes or chapters of the series, its volumes, its packs and its other files, one tab each. A tab with nothing in it is not shown.
 *
 * @example
 * ```tsx
 * <UnitTabs page={page} onShare={setSharing} />
 * ```
 */
export default function UnitTabs({ page, onShare }: UnitTabsProps): ReactNode {
	const { detail, units, volumes, specials, seriesReleases } = page;
	const { mode, counted, freshness } = detail;

	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();
	const reduced = Boolean(useReducedMotion());

	const listed = useUnitPages(page);

	// Constants
	const { view, setView, fresh, shown, at, pages, size, total, turn, way, reset } = listed;
	const packs = seriesReleases.filter(isPack).sort(byBest);
	const owned = ownedOf(
		packs,
		[page.next, ...units].flatMap((unit) => (unit?.file ? [unit.file] : [])),
	);
	const most = packs.reduce((top, { hit }) => Math.max(top, hit.seeders ?? 0), 0);
	const main = t(mainLabel(detail));
	const tabs = tabsOf(page, packs.length, t);
	const tab = tabs.find((one) => one.value === params.get("tab"))?.value ?? "units";

	// Functions
	function renderUnits(shownUnits: ReadonlyArray<Unit>, label: string, on = 0): ReactNode {
		if (counted === "volume" && shownUnits[0]?.kind === "volume") return <VolumeShelf page={page} units={units} onShare={onShare} />;
		return (
			<UnitsView page={page} units={shownUnits} view={view} at={on} way={way} label={label} fresh={shownUnits === shown ? fresh : null} onShare={onShare} />
		);
	}

	function onPage(next: number): void {
		turn(next);
		// In sight already: then nothing has to move under the pointer.
		const top = document.getElementById("series-units");
		if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
	}

	return (
		<section id="series-units" aria-label={main} className="scroll-mt-20">
			<Tabs lazy size="sm" value={tab} variant="underline" onValueChange={(next): void => patchParams({ tab: next === "units" ? null : next })}>
				<div className="@container flex items-end gap-3 border-b border-border/60">
					<Tabs.List overflow aria-label={t("series.tabs")} className="min-w-0 flex-1 gap-1 border-b-0 [scrollbar-width:none]">
						{tabs.map(({ value, label, count }) => (
							<Tabs.Trigger
								key={value}
								value={value}
								indicatorClassName="h-[3px] rounded-full bg-primary"
								className="px-3 py-2 text-[15px] font-medium aria-selected:font-semibold"
							>
								{label}
								<span className="ms-1.5 text-[12.5px] tabular-nums opacity-75">{count}</span>
							</Tabs.Trigger>
						))}
					</Tabs.List>
					{((tab === "units" && counted !== "volume" && units.length > 0) || tab === "specials") && (
						<div className="mb-1.5 shrink-0">
							<ViewPicker view={view} onView={setView} />
						</div>
					)}
					{tab === "units" && counted !== "volume" && units.length > 1 && <UnitOrder {...listed} />}
				</div>
				<Tabs.Content tabStop={false} value="units" className="mt-5">
					{units.length > 0 ? (
						<>
							<GapStrip page={page} />
							<MarksBar page={page} />
							{counted !== "volume" && <UnitFilter {...listed} mode={mode} all={units.length} />}
							{shown.length > 0 ? (
								renderUnits(shown, main, at)
							) : (
								<KaomojiEmpty
									compact
									kind="series-units-find"
									line={t("series.find.none", { mode })}
									hint={t("series.find.noneHint")}
									faces={["(・・ ) ?", "(￣ω￣;)", "┐(￣ヘ￣)┌"]}
									action={
										<button
											type="button"
											onClick={reset}
											className={cn(FOCUS_RING, "h-9 rounded-full bg-foreground/8 px-4 text-[13.5px] font-semibold hover:bg-foreground/14")}
										>
											{t("series.find.reset", { mode })}
										</button>
									}
								/>
							)}
							{pages > 1 && counted !== "volume" && (
								<div className="mt-5">
									<Pager page={at} pages={pages} total={total} size={size} label={main} onPage={onPage} />
								</div>
							)}
						</>
					) : (
						<NoUnits mode={mode} asking={freshness === "asking"} />
					)}
				</Tabs.Content>
				<Tabs.Content tabStop={false} value="volumes" className="mt-6">
					<VolumeShelf page={page} units={volumes} onShare={onShare} />
				</Tabs.Content>
				<Tabs.Content tabStop={false} value="specials" className="mt-5">
					{renderUnits(specials, t("series.tab.specials"))}
				</Tabs.Content>
				<Tabs.Content tabStop={false} value="packs" className="mt-3">
					<ul aria-label={t("series.tab.packs")} className="m-0 flex list-none flex-col gap-1 p-0">
						{packs.map((release) => (
							<ReleaseRow key={release.key} page={page} most={most} release={release} file={owned.get(release.key)} />
						))}
					</ul>
				</Tabs.Content>
				<Tabs.Content tabStop={false} value="extras" className="mt-3">
					<ExtraFiles page={page} onShare={onShare} />
				</Tabs.Content>
			</Tabs>
		</section>
	);
}
