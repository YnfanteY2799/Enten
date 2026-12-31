import { CheckIcon, ClockIcon, HardDriveIcon, type Icon } from "@phosphor-icons/react";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { MARK_TONE } from "../utils/marks.ts";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit, UnitState } from "@/api/Library/index.ts";
import type { MouseEvent, ReactNode } from "react";

/** Each state looks different without its colour too. */
export const TILE_TONE: Record<UnitState, string> = {
	watched: "bg-primary/18 text-foreground/75 hover:bg-primary/30",
	in_progress: "bg-foreground/12 hover:bg-foreground/20",
	on_disk: "bg-foreground/12 hover:bg-foreground/20",
	downloading: "bg-foreground/6 hover:bg-foreground/14",
	missing: "border border-dashed border-foreground/30 text-muted-foreground hover:border-foreground/60 hover:text-foreground",
	upcoming: "text-muted-foreground hover:bg-foreground/6",
};

export const TILE_GLYPH: Partial<Record<UnitState, Icon>> = { watched: CheckIcon, on_disk: HardDriveIcon, upcoming: ClockIcon };

type UnitTileProps = {
	page: SeriesPageModel;
	unit: Unit;
	/** Whether Tab lands on it. */
	stop: boolean;
	/** The one in the row above, or while several are picked, one of those. */
	on: boolean;
	onStop: () => void;
	onPress: (event: MouseEvent<HTMLButtonElement>) => void;
	/** Two presses. */
	onOpen: () => void;
};

/**
 * One episode or chapter as a number, in the look of its state. How far it is watched or downloaded fills it from the left. Its name and state
 * come up under the pointer.
 *
 * @example
 * ```tsx
 * <UnitTile page={page} unit={unit} stop on={false} onStop={stopHere} onPress={pick} onOpen={play} />
 * ```
 */
export default function UnitTile({ page, unit, stop, on, onStop, onPress, onOpen }: UnitTileProps): ReactNode {
	// Hooks
	const t = useT();
	const coming = useUnitFraction(unit.download);

	// Constants
	const { mode } = page.detail;
	const { id, state, number, progress, marker, skipped } = unit;
	const next = page.next?.id === id;
	const part = state === "in_progress" ? (progress?.fraction ?? 0) : state === "downloading" ? coming : 0;
	const Glyph = TILE_GLYPH[state];
	const label = unitLabel(unit, t);
	const stands = [
		next && t("series.state.next"),
		(!next || state !== "missing") && t(`series.state.${state}`, { mode }),
		marker && t("series.marks.kind", { kind: marker }),
	]
		.filter(Boolean)
		.join(", ");

	return (
		<Tooltip.Trigger
			label={`${page.titleOf(unit) ?? label} · ${stands}`}
			render={
				<button
					type="button"
					data-shelf-link
					onFocus={onStop}
					onClick={onPress}
					aria-pressed={on}
					onDoubleClick={onOpen}
					tabIndex={stop ? 0 : -1}
					className={cn(
						FOCUS_RING,
						"group/tile relative isolate grid h-14 w-full place-items-center overflow-hidden rounded-[16px] font-heading text-[20px] leading-none font-semibold tabular-nums transition-[background-color,border-color,color,translate,scale] duration-200 select-none hover:-translate-y-0.5 active:scale-95 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
						next && part === 0 ? "bg-primary text-primary-foreground hover:bg-primary/90" : TILE_TONE[state],
						number > 999 && "text-[17px]",
						skipped && "opacity-60",
					)}
				>
					{part > 0 && (
						<span
							aria-hidden
							style={{ transform: `scaleX(${String(part)})` }}
							className="absolute inset-0 -z-10 origin-left bg-primary/45 transition-transform duration-500 motion-reduce:transition-none"
						/>
					)}
					<span aria-hidden>{number}</span>
					{Glyph && !next && (
						<Glyph
							aria-hidden
							key={state}
							weight="bold"
							className="absolute top-2 right-2 size-3 opacity-75 transition-[scale] duration-300 @max-[40rem]:top-1.5 @max-[40rem]:right-1.5 motion-safe:starting:scale-0"
						/>
					)}
					{marker && marker !== "canon" && <span aria-hidden className={cn("absolute inset-x-3 bottom-1.5 h-0.75 rounded-full", MARK_TONE[marker].bar)} />}
					<span
						aria-hidden
						className={cn(
							"pointer-events-none absolute inset-0 rounded-[inherit] border-[2.5px] border-foreground transition-[opacity,scale] duration-250 motion-reduce:transition-none",
							on ? "scale-100 opacity-100" : "scale-75 opacity-0",
						)}
					/>
					<span className="sr-only">
						{label}, {stands}
					</span>
				</button>
			}
		/>
	);
}
