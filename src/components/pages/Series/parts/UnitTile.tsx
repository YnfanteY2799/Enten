import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { MARK_TONE, TILE_GLYPH, TILE_TONE } from "../utils/marks.ts";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";
import type { MouseEvent, ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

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

/** How much of it is watched or downloaded, from 0 to 1. */
function filledOf({ state, progress }: Unit, coming: number): number {
	if (state === "in_progress") return progress?.fraction ?? 0;
	return state === "downloading" ? coming : 0;
}

/** Where it stands, in words. */
function standsOf({ state, marker }: Unit, mode: Mode, next: boolean, t: IntlState["t"]): string {
	return [
		next && t("series.state.next"),
		(!next || state !== "missing") && t(`series.state.${state}`, { mode }),
		marker && t("series.marks.kind", { kind: marker }),
	]
		.filter(Boolean)
		.join(", ");
}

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
	const { id, state, number, marker, skipped } = unit;
	const next = page.next?.id === id;
	const part = filledOf(unit, coming);
	const Glyph = TILE_GLYPH[state];
	const label = unitLabel(unit, t);
	const stands = standsOf(unit, mode, next, t);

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
