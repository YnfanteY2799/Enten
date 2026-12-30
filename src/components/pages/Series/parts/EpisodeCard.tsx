import { DownloadSimpleIcon, EyeIcon, EyeSlashIcon, PlayIcon, SpinnerGapIcon, WarningIcon, WaveformIcon } from "@phosphor-icons/react";
import { MoreButton, RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useUnitFraction from "../utils/useUnitFraction.ts";
import useStill from "../utils/still.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { unitFacts, unitLabel } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { targetOf } from "../utils/play.ts";
import MarkTag from "./marks/MarkTag.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import UnitBadge from "./UnitBadge.tsx";
import UnitCheck from "./UnitCheck.tsx";
import UnitMenu from "./UnitMenu.tsx";

import type { CSSProperties, PointerEvent, ReactNode } from "react";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";

/** A picture that is not here is printed in dots. */
const DOTS: CSSProperties = {
	maskImage: "radial-gradient(circle at center, black 34%, transparent 46%)",
	maskSize: "5px 5px",
};

/** The first cards come in one after the other; the rest of them are under the window anyway. */
const STAGGERED = 16;

type EpisodeCardProps = {
	page: SeriesPageModel;
	unit: Unit;
	index: number;
	/** The card Tab lands on. */
	stop: boolean;
	onStop: (index: number) => void;
	onShare: (file: LibraryFile) => void;
};

/**
 * One episode: its picture with the number, the mark that says it is watched, and what can be done with it at once, *Watch* or *Get*. Pressing
 * the card points the release picker at it.
 *
 * What is not on this computer is printed in dots; a download fills the picture in from the left as it comes.
 *
 * @example
 * ```tsx
 * <EpisodeCard page={page} unit={unit} index={0} stop onStop={keys.onStop} onShare={setSharing} />
 * ```
 */
export default function EpisodeCard({ page, unit, index, stop, onStop, onShare }: EpisodeCardProps): ReactNode {
	// Hooks
	const words = useIntl();
	const play = usePlay();
	const coming = useUnitFraction(unit.download);
	const { picture, hidden } = useStill(page.detail.series, unit, page.shield.hides("picture", page.asSpoiler(unit)));
	const reduce = Boolean(useReducedMotion());
	const on = usePlayerStore((state) => unit.file !== null && state.open.has(unit.file.id));

	// Constants
	const { t } = words;
	const { detail, selected, select, next, finding, getUnit, releasesState } = page;
	const { series, mode } = detail;
	const { id, state, number, progress } = unit;
	const title = page.titleOf(unit);
	const veiled = unit.title !== null && page.shield.hides("title", page.asSpoiler(unit));
	const label = unitLabel(unit, t);
	const facts = unitFacts(unit, words);
	const target = targetOf(detail, unit.file, unit);
	const current = selected?.id === id;
	const here = unit.file !== null && !unit.file.missing;
	const follows = next?.id === id && state !== "in_progress" && state !== "downloading";
	const busy = finding === id;
	const tabIndex = stop ? 0 : -1;
	// Watched and gone is no gap: it stays whole, only quieter.
	const printed = here || state === "watched" ? 1 : state === "downloading" ? coming : 0;
	const action =
		"pointer-events-auto grid size-9 place-items-center rounded-full shadow-md transition-[background-color,scale] hover:scale-108 motion-reduce:transition-none";

	// Functions
	/** The picture leans away from the pointer. */
	function onPointerMove({ currentTarget, clientX, clientY }: PointerEvent<HTMLElement>): void {
		if (reduce) return;
		const box = currentTarget.getBoundingClientRect();
		currentTarget.style.setProperty("--lean-x", String(-(((clientX - box.left) / box.width) * 2 - 1)));
		currentTarget.style.setProperty("--lean-y", String(-(((clientY - box.top) / box.height) * 2 - 1)));
	}

	return (
		<RightClickMenu row={<li className="relative min-w-0" />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
			<m.div
				animate={{ opacity: 1, y: 0 }}
				onPointerMove={onPointerMove}
				initial={reduce ? false : { opacity: 0, y: 12 }}
				className="group/ep relative [--lean-x:0] [--lean-y:0]"
				transition={{ duration: 0.38, ease: MOTION_EASE_SMOOTH, delay: Math.min(index, STAGGERED) * 0.022 }}
			>
				<button
					type="button"
					data-shelf-link
					tabIndex={tabIndex}
					aria-pressed={current}
					onFocus={(): void => onStop(index)}
					onClick={(): void => select(unit, true)}
					className="peer block w-full rounded-[18px] text-left outline-none"
				>
					<span
						style={{ backgroundColor: series.coverColor ? `color-mix(in oklab, ${series.coverColor} 26%, black)` : undefined }}
						className={cn(
							"relative isolate block aspect-video overflow-hidden rounded-[18px] bg-black ring-1 ring-foreground/12 transition-shadow duration-300",
							"in-focus-visible:outline-offset-[var(--enten-focus-offset)] in-focus-visible:outline-[length:var(--enten-focus-width)] in-focus-visible:outline-sidebar-ring in-focus-visible:outline-solid",
							current ? "ring-[3px] ring-primary" : "group-hover/ep:ring-foreground/40",
						)}
					>
						<span
							aria-hidden
							className={cn(
								"absolute -inset-2 -z-10 transition-[scale,translate] duration-500 ease-out group-hover/ep:translate-x-[calc(var(--lean-x)*7px)] group-hover/ep:translate-y-[calc(var(--lean-y)*5px)] group-hover/ep:scale-106 motion-reduce:transition-none",
								hidden && "blur-lg",
							)}
						>
							<span
								style={{ ...picture, ...DOTS }}
								className={cn("absolute inset-0 transition-opacity duration-300", printed < 1 ? "opacity-70 group-hover/ep:opacity-100" : "opacity-0")}
							/>
							<span
								style={{ ...picture, clipPath: `inset(0 ${String(Math.round((1 - printed) * 1000) / 10)}% 0 0)` }}
								className={cn(
									"absolute inset-0 transition-[clip-path,opacity,filter] duration-500 ease-out motion-reduce:transition-none",
									unit.skipped && "opacity-45 group-hover/ep:opacity-100",
									state === "watched" && "opacity-65 saturate-50 group-hover/ep:opacity-100 group-hover/ep:saturate-100",
								)}
							/>
						</span>
						<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/80 via-black/15 via-55% to-black/25" />
						<span className="absolute top-2.5 right-2.5">
							{follows ? (
								<span className="inline-flex h-6 items-center rounded-full bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground">
									{t("series.state.next")}
								</span>
							) : (
								state !== "watched" && <UnitBadge onArt unit={unit} mode={mode} />
							)}
						</span>
						<span aria-hidden className="absolute bottom-2 left-3 font-heading text-[30px] leading-none font-bold text-white tabular-nums">
							{number}
						</span>
						{progress && progress.fraction > 0 && !progress.completed && (
							<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
								<span className="block size-full origin-left bg-primary" style={{ transform: `scaleX(${String(progress.fraction)})` }} />
							</span>
						)}
					</span>
					{/* The number is on the picture, so without a title the date stands alone. */}
					<span className="sr-only">
						{label}, {t(`series.state.${state}`, { mode })}.
					</span>
					{title && (
						<span title={title} className="mt-2 block truncate px-0.5 text-[14px] font-semibold">
							{title}
						</span>
					)}
					{veiled && (
						<span className="mt-2 flex items-center gap-1.5 px-0.5 text-[14px] font-semibold text-muted-foreground">
							<EyeSlashIcon aria-hidden className="size-4 shrink-0" />
							<span className="truncate">{label}</span>
							<span className="sr-only">{t("series.shield.hidden")}</span>
						</span>
					)}
					{here && unit.file?.problem && (
						<span className="mt-1 flex items-center gap-1.5 px-0.5 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">
							<WarningIcon aria-hidden weight="fill" className="size-3.5 shrink-0" />
							<span className="truncate">{t(`library.health.${unit.file.problem}`)}</span>
						</span>
					)}
					{(facts || unit.marker) && (
						<span className={cn("flex items-center gap-2 px-0.5 text-[12.5px] text-muted-foreground tabular-nums", title || veiled ? "mt-0.5" : "mt-2")}>
							{unit.marker && <MarkTag marker={unit.marker} />}
							<span className="truncate">{facts}</span>
						</span>
					)}
				</button>
				<span className="pointer-events-none absolute inset-x-0 top-0 block aspect-video">
					{state !== "upcoming" && (
						<span className="absolute top-1 left-1">
							<UnitCheck onArt page={page} unit={unit} tabIndex={tabIndex} />
						</span>
					)}
					<span className="absolute right-2 bottom-2 flex items-center gap-1.5">
						{(veiled || (hidden && page.shield.on(series.seriesId ?? 0))) && (
							<button
								type="button"
								tabIndex={tabIndex}
								title={t("series.shield.show")}
								aria-label={`${t("series.shield.show")}: ${label}`}
								onClick={(): void => page.shield.show(page.asSpoiler(unit), true)}
								className={cn(
									FOCUS_RING,
									"pointer-events-auto grid size-8 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-focus-within/ep:opacity-100 group-hover/ep:opacity-100 hover:bg-white hover:text-black",
								)}
							>
								<EyeIcon aria-hidden weight="bold" className="size-4" />
							</button>
						)}
						<span className="pointer-events-auto rounded-full bg-black/60 opacity-0 transition-opacity group-focus-within/ep:opacity-100 group-hover/ep:opacity-100 has-data-popup-open:opacity-100 [&_button]:text-white [&_button:hover]:bg-white/20">
							<MoreButton name={label} busy={false} tabIndex={tabIndex}>
								<UnitMenu page={page} unit={unit} onShare={onShare} />
							</MoreButton>
						</span>
						{target && (
							<button
								type="button"
								tabIndex={tabIndex}
								onClick={(): void => play(target)}
								title={t(on ? "series.primary.playing" : "player.watch", { unit: label })}
								aria-label={t(on ? "series.primary.playing" : "player.watch", { unit: label })}
								className={cn(FOCUS_RING, action, on ? "bg-primary text-primary-foreground" : "bg-white/92 text-black hover:bg-white")}
							>
								{on ? <WaveformIcon aria-hidden weight="bold" className="size-4" /> : <PlayIcon aria-hidden weight="fill" className="size-4" />}
							</button>
						)}
						{state === "missing" && releasesState !== "off" && (
							<button
								type="button"
								aria-disabled={busy}
								tabIndex={tabIndex}
								onClick={(): void => void getUnit(unit)}
								title={t(busy ? "series.primary.finding" : "series.get.unit", { unit: label })}
								aria-label={t(busy ? "series.primary.finding" : "series.get.unit", { unit: label })}
								className={cn(FOCUS_RING, action, "bg-black/60 text-white hover:bg-white hover:text-black")}
							>
								{busy ? (
									<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
								) : (
									<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
								)}
							</button>
						)}
					</span>
				</span>
			</m.div>
		</RightClickMenu>
	);
}
