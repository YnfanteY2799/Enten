import { DownloadSimpleIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { MoreButton, RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { unitFacts, unitLabel } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import UnitBadge from "./UnitBadge.tsx";
import UnitCheck from "./UnitCheck.tsx";
import UnitMenu from "./UnitMenu.tsx";
import { EYEBROW } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type ChapterRowsProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	label: string;
	onShare: (file: LibraryFile) => void;
};

/**
 * Chapters as rows with big numbers, under the volume they are in. Choosing one points the release picker at it.
 *
 * @example
 * ```tsx
 * <ChapterRows page={page} units={shown} label="Chapters" onShare={setSharing} />
 * ```
 */
export default function ChapterRows({ page, units, label, onShare }: ChapterRowsProps): ReactNode {
	// Hooks
	const words = useIntl();
	const keys = useShelfKeys(units.length);

	// Constants
	const { t } = words;
	const { detail, selected, select, finding, getUnit, next } = page;
	const { mode } = detail;
	// Only a file's name says which volume a chapter is in, so without one there is nothing to put above the rows.
	const inVolumes = page.units.some((unit) => unit.volume !== null);

	return (
		<ul ref={keys.ref} aria-label={label} onKeyDown={keys.onKeyDown} className="m-0 flex list-none flex-col p-0">
			{units.map((unit, index) => {
				const { id, number, state, volume, progress, file } = unit;
				const current = selected?.id === id;
				const above = units[index - 1];
				const heading = inVolumes && (!above || above.volume !== volume);
				const name = unitLabel(unit, t);
				const facts = [page.titleOf(unit), unitFacts(unit, words), file?.group].filter(Boolean).join(" · ");
				const busy = finding === id;
				return (
					<RightClickMenu key={id} row={<li />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
						{heading && (
							<p className={cn(EYEBROW, "px-3 pt-4 pb-1")}>{volume === null ? t("series.noVolume") : t("series.unit", { kind: "volume", n: volume })}</p>
						)}
						<div
							className={cn(
								"group/row flex items-center gap-1.5 rounded-[18px] pr-3 transition-colors hover:bg-foreground/5",
								current && "bg-primary/10 hover:bg-primary/12",
							)}
						>
							<button
								type="button"
								data-shelf-link
								aria-pressed={current}
								tabIndex={index === keys.stop ? 0 : -1}
								onFocus={(): void => keys.onStop(index)}
								onClick={(): void => select(unit, true)}
								className={cn(FOCUS_RING, "flex min-w-0 flex-1 items-center gap-4 rounded-[18px] py-2.5 pl-3 text-left")}
							>
								<span
									aria-hidden
									className={cn(
										"w-17 shrink-0 text-right font-heading text-[27px] leading-none font-semibold tabular-nums",
										state === "watched" ? "text-foreground/40" : "text-foreground",
									)}
								>
									{number}
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate text-[14.5px] font-semibold">{name}</span>
									{facts && <span className="block truncate text-[13px] text-muted-foreground">{facts}</span>}
									{progress && progress.fraction > 0 && !progress.completed && (
										<span aria-hidden className="mt-1.5 block h-0.75 max-w-48 overflow-hidden rounded-full bg-foreground/12">
											<span className="block size-full origin-left bg-primary" style={{ transform: `scaleX(${String(progress.fraction)})` }} />
										</span>
									)}
								</span>
								{next?.id === id && state !== "in_progress" ? (
									<span className="inline-flex h-6 items-center rounded-full bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground">
										{t("series.state.next")}
									</span>
								) : (
									// The mark at the end of the row says that it is read.
									state !== "watched" && <UnitBadge unit={unit} mode={mode} />
								)}
								<span className="sr-only">{t(`series.state.${state}`, { mode })}</span>
							</button>
							{state === "missing" && (
								<button
									type="button"
									tabIndex={index === keys.stop ? 0 : -1}
									aria-disabled={busy}
									aria-label={t("series.get.unit", { unit: name })}
									onClick={(): void => void getUnit(unit)}
									className={cn(
										FOCUS_RING,
										"inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground/8 px-4 text-[13.5px] font-semibold hover:bg-foreground/15",
									)}
								>
									{busy ? (
										<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
									) : (
										<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
									)}
									{t("search.row.get")}
								</button>
							)}
							<span className="opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-data-popup-open:opacity-100">
								<MoreButton name={name} busy={false} tabIndex={index === keys.stop ? 0 : -1}>
									<UnitMenu page={page} unit={unit} onShare={onShare} />
								</MoreButton>
							</span>
							{state !== "upcoming" && <UnitCheck page={page} unit={unit} tabIndex={index === keys.stop ? 0 : -1} />}
						</div>
					</RightClickMenu>
				);
			})}
		</ul>
	);
}
