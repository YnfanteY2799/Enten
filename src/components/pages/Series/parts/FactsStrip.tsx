import { CalendarCheckIcon, ClockIcon, HardDriveIcon, HourglassIcon, PencilSimpleIcon, StackIcon, type Icon } from "@phosphor-icons/react";
import { finishOf, offersFor } from "@/components/pages/Library/utils/finish.ts";
import { longText, rateText } from "@/components/pages/Library/utils/words.ts";
import useCountDraft from "@/components/pages/Library/utils/useCountDraft.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { relative } from "@/components/pages/Home/utils/words.ts";
import { dateParts, usualMinutes } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { CARD, EYEBROW, PILL } from "./card.ts";
import type { ReactNode } from "react";
import QuickCount from "./QuickCount.tsx";
import ScoreScale from "./ScoreScale.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";

const DAY_MS = 86_400_000;

/** Days to be done by that are offered here. The rest is in *Edit*. */
const OFFERS = 2;

const LINK = "rounded-md font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground";

function Fact({ id, icon: Glyph, label, value, children }: { id: string; icon: Icon; label: string; value: ReactNode; children?: ReactNode }): ReactNode {
	return (
		<div data-fact={id} className="relative flex min-w-0 items-start gap-3 before:absolute before:inset-y-0 before:-left-5 before:w-px before:bg-foreground/16">
			<Glyph aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-primary" />
			<div className="min-w-0">
				<dt className="text-[12.5px] text-muted-foreground">{label}</dt>
				<dd className="m-0 mt-0.5 text-[15.5px] leading-snug font-semibold tabular-nums">{value}</dd>
				<dd className="m-0 mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] leading-snug text-muted-foreground tabular-nums empty:hidden">{children}</dd>
			</div>
		</div>
	);
}

type FactsStripProps = {
	page: SeriesPageModel;
	onEdit: () => void;
	onGetMissing: () => void;
};

/**
 * Where you are in the series: the count and the scores, and between them what helps to decide. How much time is left, what is here, by when you would
 * be done, and when you were last here.
 *
 * Everything follows the count while it changes, before it is saved.
 *
 * @example
 * ```tsx
 * <FactsStrip page={page} onEdit={() => setTracking(true)} onGetMissing={() => setGetting(true)} />
 * ```
 */
export default function FactsStrip({ page, onEdit, onGetMissing }: FactsStripProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const count = useCountDraft(page.done, page.setDone);

	// Constants
	const { detail, item, edits, units, total, next, missing, releasesState } = page;
	const { series, mode, counted, bytes } = detail;
	const { value } = count;
	const minutes = mode === "anime" ? (usualMinutes(units) ?? item?.minutes ?? null) : null;
	const passed = units.filter((unit) => unit.skipped).length;
	const left = total === null ? null : Math.max(0, total - value - passed);
	const kind = counted === "special" ? "episode" : counted;
	const out = units.filter((unit) => unit.state !== "upcoming").length;
	const here = units.filter(({ file }) => file && !file.missing).length;
	const coming = units.filter((unit) => unit.download).length;
	const day = (at: number): string => intl.formatDate(at, dateParts(at));

	// Functions
	function standing(): string {
		if (left === 0) return t("series.primary.finished");
		if (value === 0) return t("series.progress.none", { mode });
		if (!next && value === page.done) return t("series.primary.upToDate");
		return left === null ? t(`library.editor.done.${kind}`) : t("series.progress.left", { kind, count: left });
	}

	function renderTime(): ReactNode {
		if (minutes === null || total === null) return null;
		const all = longText(Math.round(minutes * total), t);
		const going = value > 0 && left !== null && left > 0;
		return (
			<Fact
				id="time"
				icon={HourglassIcon}
				label={t(going ? "series.progress.time" : "series.watchTime")}
				value={going ? longText(Math.round(minutes * left), t) : all}
			>
				{going ? t("series.facts.all", { long: all }) : total > 1 && t("series.each", { n: minutes })}
			</Fact>
		);
	}

	function renderHere(): ReactNode {
		if (out === 0) return null;
		return (
			<Fact id="here" icon={HardDriveIcon} label={t("series.disk")} value={t("series.disk.of", { here, total: out })}>
				{coming > 0 && <span>{t("series.facts.coming", { count: coming })}</span>}
				{missing.length > 0 && releasesState !== "off" ? (
					<button type="button" data-facts-missing onClick={onGetMissing} className={cn(FOCUS_RING, LINK)}>
						{t("series.facts.get", { count: missing.length })}
					</button>
				) : (
					bytes > 0 && formatSizeBytes(bytes)
				)}
			</Fact>
		);
	}

	function renderFinish(): ReactNode {
		if (!item) return null;
		if (left === 0 || item.status === "completed") {
			if (item.completedAt === null) return null;
			const took = item.startedAt === null ? 0 : Math.round((item.completedAt - item.startedAt) / DAY_MS) + 1;
			return (
				<Fact id="finish" icon={CalendarCheckIcon} label={t("series.info.finished")} value={day(item.completedAt)}>
					{took > 0 && t("series.facts.took", { count: took })}
				</Fact>
			);
		}
		const counting = { ...item, done: value };
		const finish = finishOf(counting);
		if (finish && item.finishBy !== null) {
			const late = finish.days <= 0;
			return (
				<Fact id="finish" icon={CalendarCheckIcon} label={t("library.finish.label")} value={day(item.finishBy)}>
					{late
						? t("series.facts.late")
						: finish.left > 0 && [rateText(finish, finish.days, t), finish.minutes > 0 && longText(finish.minutes, t)].filter(Boolean).join(" · ")}
					<button type="button" onClick={(): void => edits.change(item, { finishBy: null })} className={cn(FOCUS_RING, LINK)}>
						{t("library.finish.clear")}
					</button>
				</Fact>
			);
		}
		const offers = offersFor(counting).slice(0, OFFERS);
		// The last one, or a film, needs no plan.
		if (offers.length === 0 || left === 1) return null;
		return (
			<Fact
				id="finish"
				icon={CalendarCheckIcon}
				label={t("library.finish.label")}
				value={
					<span className="flex flex-wrap gap-1.5 pt-0.5">
						{offers.map(({ at, rate }) => (
							<button
								key={at}
								type="button"
								data-facts-offer
								title={t("series.facts.finish", { when: day(at) })}
								onClick={(): void => edits.change(item, { finishBy: at })}
								className={cn(
									FOCUS_RING,
									"h-7 rounded-full border border-border px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors hover:border-foreground/40 hover:bg-foreground/6",
								)}
							>
								{t("library.finish.offer", { rate: rate ? rateText(rate, 0, t) : t("library.finish.ends"), when: day(at) })}
							</button>
						))}
					</span>
				}
			/>
		);
	}

	const last = item?.lastActivityAt ?? null;
	const began = item?.startedAt ?? null;
	return (
		<section data-facts-strip aria-label={t("series.progress.title")} className={cn(CARD, "@container")}>
			<div className="grid gap-x-9 gap-y-6 p-5 @2xl:grid-cols-[minmax(0,1fr)_15rem] @4xl:grid-cols-[auto_minmax(0,1fr)_15rem]">
				<div className="flex min-w-0 flex-col">
					<p role="status" className={EYEBROW}>
						{standing()}
					</p>
					<div className="mt-1.5">
						<QuickCount page={page} count={count} />
					</div>
					<button type="button" data-progress-edit onClick={onEdit} className={cn(FOCUS_RING, PILL, "mt-4 h-9 self-start bg-transparent px-4 text-[13.5px]")}>
						<PencilSimpleIcon aria-hidden weight="bold" className="size-4" />
						{t("series.progress.edit")}
					</button>
				</div>
				<div className="min-w-0 border-foreground/16 has-[dl:empty]:hidden @max-4xl:order-last @max-4xl:col-span-full @max-4xl:border-t @max-4xl:pt-5 @4xl:border-x @4xl:px-9">
					{/* A bar stands left of each one. Clipped at the side, so the first of every row has none, however many fit in it. */}
					<dl className="m-0 grid h-full grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] content-center gap-x-10 gap-y-5 overflow-x-clip @4xl:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
						{renderTime()}
						{mode === "manga" && counted !== "volume" && series.volumes !== null && (
							<Fact id="volumes" icon={StackIcon} label={t("series.tab.volumes")} value={intl.formatNumber(series.volumes)} />
						)}
						{renderHere()}
						{renderFinish()}
						{last !== null && (
							<Fact id="last" icon={ClockIcon} label={t("series.info.last")} value={relative(last, intl)}>
								{began !== null && t("series.facts.since", { when: day(began) })}
							</Fact>
						)}
					</dl>
				</div>
				<ScoreScale page={page} />
			</div>
		</section>
	);
}
