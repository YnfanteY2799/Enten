import { MoreButton } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { unitLabel } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import UnitPicture from "./UnitPicture.tsx";
import UnitAction from "./UnitAction.tsx";
import UnitBadge from "./UnitBadge.tsx";
import UnitCheck from "./UnitCheck.tsx";
import UnitMenu from "./UnitMenu.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import RowWords from "./RowWords.tsx";

import type { Fresh } from "../utils/unitFresh.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type UnitRowProps = {
	page: SeriesPageModel;
	unit: Unit;
	/** Its last news, in the place of its date. */
	fresh?: Fresh;
	/** Whether Tab lands on it. */
	stop: boolean;
	onStop?: () => void;
	onShare: (file: LibraryFile) => void;
};

/**
 * One episode or chapter as a row: its number, for an episode its picture, what it is called and where it stands, and what can be done with it.
 * Pressing it points the release picker at it.
 *
 * @example
 * ```tsx
 * <UnitRow page={page} unit={unit} stop onShare={setSharing} />
 * ```
 */
export default function UnitRow({ page, unit, fresh, stop, onStop, onShare }: UnitRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, selected, select, next } = page;
	const { mode, series } = detail;
	const { id, number, state } = unit;
	const current = selected?.id === id;
	const label = unitLabel(unit, t);
	const tabIndex = stop ? 0 : -1;

	return (
		<div
			className={cn(
				"group/ep flex items-center gap-1.5 rounded-[18px] pr-3 transition-colors hover:bg-foreground/5",
				current && "bg-primary/10 hover:bg-primary/12",
			)}
		>
			<button
				type="button"
				data-shelf-link
				tabIndex={tabIndex}
				aria-pressed={current}
				onFocus={onStop}
				onClick={(): void => select(unit, true)}
				className={cn(FOCUS_RING, "flex min-w-0 flex-1 items-center gap-4 rounded-[18px] py-2 pl-3 text-left")}
			>
				<span
					aria-hidden
					className={cn(
						"w-17 shrink-0 text-right font-heading text-[27px] leading-none font-semibold tabular-nums @max-[38rem]:w-11 @max-[38rem]:text-[22px]",
						state === "watched" ? "text-foreground/40" : "text-foreground",
					)}
				>
					{number}
				</span>
				{mode === "anime" && (
					<span
						style={{ backgroundColor: series.coverColor ? `color-mix(in oklab, ${series.coverColor} 26%, black)` : undefined }}
						className="relative isolate block aspect-video w-27 shrink-0 overflow-hidden rounded-[12px] bg-black ring-1 ring-foreground/12 @max-[38rem]:hidden"
					>
						<UnitPicture page={page} unit={unit} className="transition-[scale] duration-500 ease-out group-hover/ep:scale-108 motion-reduce:transition-none" />
					</span>
				)}
				<RowWords page={page} unit={unit} fresh={fresh} />
				{next?.id === id && state !== "in_progress" ? (
					<span className="inline-flex h-6 shrink-0 items-center rounded-full bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground">
						{t("series.state.next")}
					</span>
				) : (
					// The mark at the end of the row says that it is watched or read.
					state !== "watched" && <UnitBadge unit={unit} mode={mode} />
				)}
				<span className="sr-only">{t(`series.state.${state}`, { mode })}</span>
			</button>
			<UnitAction page={page} unit={unit} tabIndex={tabIndex} />
			<span className="opacity-0 transition-opacity group-focus-within/ep:opacity-100 group-hover/ep:opacity-100 has-data-popup-open:opacity-100">
				<MoreButton name={label} busy={false} tabIndex={tabIndex}>
					<UnitMenu page={page} unit={unit} onShare={onShare} />
				</MoreButton>
			</span>
			{state !== "upcoming" ? <UnitCheck page={page} unit={unit} tabIndex={tabIndex} /> : <span aria-hidden className="size-9 shrink-0" />}
		</div>
	);
}
