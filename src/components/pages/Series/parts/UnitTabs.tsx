import { SortAscendingIcon, SortDescendingIcon } from "@phosphor-icons/react";
import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import Pager from "@/components/pages/Search/parts/Pager.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { byBest, isPack } from "../utils/releases.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ownedOf } from "../utils/owned.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import useUnitPages from "../utils/useUnitPages.ts";
import type { ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import EpisodeGrid from "./EpisodeGrid.tsx";
import SmoothHeight from "./SmoothHeight.tsx";
import UnitNumbers from "./UnitNumbers.tsx";
import ViewPicker from "./ViewPicker.tsx";
import UnitRows from "./UnitRows.tsx";
import VolumeShelf from "./VolumeShelf.tsx";
import ReleaseRow from "./ReleaseRow.tsx";
import ExtraFiles from "./ExtraFiles.tsx";
import GapStrip from "./GapStrip.tsx";
import MarksBar from "./marks/MarksBar.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";

type UnitTabsProps = { page: SeriesPageModel; onShare: (file: LibraryFile) => void };
type Tab = "units" | "volumes" | "specials" | "packs" | "extras";

/** The page that goes leaves to where it lies among the others, and the next one comes from the other side. */
const TURN: Variants = {
	from: (way: number) => ({ opacity: 0, x: way * 32 }),
	here: { opacity: 1, x: 0, transition: { duration: 0.36, ease: MOTION_EASE_SMOOTH } },
	gone: (way: number) => ({ opacity: 0, x: way * -32, transition: { duration: 0.18 } }),
};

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
	const { mode, counted, extras, anilist } = detail;

	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();
	const reduced = Boolean(useReducedMotion());

	const { view, setView, newest, flip, shown, at, pages, size, turn, way } = useUnitPages(page);

	// Constants
	const slide = reduced ? 0 : way;
	const packs = seriesReleases.filter(isPack).sort(byBest);
	const owned = ownedOf(
		packs,
		[page.next, ...units].flatMap((unit) => (unit?.file ? [unit.file] : [])),
	);
	const most = packs.reduce((top, { hit }) => Math.max(top, hit.seeders ?? 0), 0);
	const main = t(`series.tab.${counted === "volume" ? "volumes" : mode === "anime" ? "episodes" : "chapters"}`);
	const tabs: ReadonlyArray<{ value: Tab; label: string; count: number }> = [
		{ value: "units", label: main, count: units.length },
		...(volumes.length > 0 ? [{ value: "volumes" as const, label: t("series.tab.volumes"), count: volumes.length }] : []),
		...(specials.length > 0 ? [{ value: "specials" as const, label: t("series.tab.specials"), count: specials.length }] : []),
		...(packs.length > 0 ? [{ value: "packs" as const, label: t("series.tab.packs"), count: packs.length }] : []),
		...(extras.length > 0 ? [{ value: "extras" as const, label: t("series.tab.extras"), count: extras.length }] : []),
	];
	const tab = tabs.find((one) => one.value === params.get("tab"))?.value ?? "units";

	// Functions
	function renderUnits(shownUnits: ReadonlyArray<Unit>, label: string): ReactNode {
		if (counted === "volume" && shownUnits[0]?.kind === "volume") return <VolumeShelf page={page} units={units} onShare={onShare} />;
		const View = { cards: EpisodeGrid, list: UnitRows, numbers: UnitNumbers }[view];
		const token = `${view}-${String(newest)}-${String(shownUnits[0]?.id ?? 0)}`;
		return (
			<SmoothHeight token={token}>
				<AnimatePresence mode="popLayout" custom={slide}>
					<m.div key={token} custom={slide} variants={TURN} initial="from" animate="here" exit="gone">
						<View page={page} units={shownUnits} label={label} onShare={onShare} />
					</m.div>
				</AnimatePresence>
			</SmoothHeight>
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
					{tab === "units" && counted !== "volume" && units.length > 1 && (
						<button
							type="button"
							onClick={flip}
							title={t(newest ? "series.sort.newest" : "series.sort.oldest")}
							className={cn(
								FOCUS_RING,
								"mb-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-foreground/75 hover:bg-foreground/8 hover:text-foreground",
							)}
						>
							{newest ? (
								<SortDescendingIcon aria-hidden weight="bold" className="size-4" />
							) : (
								<SortAscendingIcon aria-hidden weight="bold" className="size-4" />
							)}
							<span className="@max-[44rem]:sr-only">{t(newest ? "series.sort.newest" : "series.sort.oldest")}</span>
						</button>
					)}
				</div>
				<Tabs.Content tabStop={false} value="units" className="mt-5">
					{units.length > 0 ? (
						<>
							<GapStrip page={page} />
							<MarksBar page={page} />
							{renderUnits(shown, main)}
							{pages > 1 && counted !== "volume" && (
								<div className="mt-5">
									<Pager page={at} pages={pages} total={units.length} size={size} label={main} onPage={onPage} />
								</div>
							)}
						</>
					) : (
						<KaomojiEmpty
							compact
							kind="series-units"
							faces={["(・_・)ノ", "( ˙꒳˙ )?", "(￣▽￣*)ゞ"]}
							line={t(anilist === "asking" ? "series.asking" : "series.units.none", { mode })}
							hint={anilist === "asking" ? undefined : t("series.units.noneHint", { mode })}
						/>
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
