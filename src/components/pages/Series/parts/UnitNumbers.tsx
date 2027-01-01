import { RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { bookOf, targetOf } from "../utils/play.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { ListChecksIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { TILE_GLYPH, TILE_TONE } from "../utils/marks.ts";
import UnitTile from "./UnitTile.tsx";
import SeveralUnits from "./SeveralUnits.tsx";
import UnitMenu from "./UnitMenu.tsx";
import UnitRow from "./UnitRow.tsx";

import type { FreshMap } from "../utils/unitFresh.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit, UnitState } from "@/api/Library/index.ts";

type UnitNumbersProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	label: string;
	fresh?: FreshMap | null;
	onShare: (file: LibraryFile) => void;
};

/** In the order of the key. */
const STATES: ReadonlyArray<UnitState> = ["watched", "in_progress", "on_disk", "downloading", "missing", "upcoming"];

/**
 * Episodes or chapters as numbers, in rows of ten: many of them at once, each in the look of its state, with a key of those looks. The picked one
 * is above them as a row, with all that can be done with it, and stays in sight. Two presses on a number play or open it.
 *
 * Several are picked with *Select*, with Ctrl and a press, or with Shift for all between two, and are marked together.
 *
 * Trap: the row above does not follow the pointer. On the way to its buttons the pointer passes other numbers, and the row would change under it.
 *
 * @example
 * ```tsx
 * <UnitNumbers page={page} units={shown} label="Episodes" onShare={setSharing} />
 * ```
 */
export default function UnitNumbers({ page, units, label, fresh, onShare }: UnitNumbersProps): ReactNode {
	const { detail, selected, select } = page;
	const { mode } = detail;

	// Refs
	/** Where Shift counts from. */
	const fromRef = useRef<number | null>(null);

	// State
	const [several, setSeveral] = useState<ReadonlySet<number> | null>(null);

	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const reduce = Boolean(useReducedMotion());
	const keys = useShelfKeys(units.length);

	// Constants
	// Always one of the numbers below it: when the picked one is on another page or the filter leaves it out, the next one to watch, or the first.
	const row = units.find(({ id }) => id === selected?.id) ?? units.find(({ id }) => id === page.next?.id) ?? units[0];
	const picked = several ? units.filter(({ id }) => several.has(id)) : [];
	const states = STATES.filter((state) => units.some((unit) => unit.state === state));

	// Functions
	function stop(): void {
		fromRef.current = null;
		setSeveral(null);
	}

	function press({ shiftKey, ctrlKey, metaKey }: MouseEvent, unit: Unit): void {
		const from = units.findIndex(({ id }) => id === (fromRef.current ?? row?.id));
		const to = units.indexOf(unit);
		fromRef.current = unit.id;
		if (shiftKey) {
			const between = units.slice(Math.min(from < 0 ? to : from, to), Math.max(from, to) + 1);
			setSeveral((prev) => new Set([...(prev ?? []), ...between.map(({ id }) => id)]));
		} else if (several || ctrlKey || metaKey) {
			const now = new Set(several);
			if (!now.delete(unit.id)) now.add(unit.id);
			setSeveral(now);
		} else select(unit);
	}

	function open(unit: Unit): void {
		if (several) return;
		const target = targetOf(detail, unit.file, unit);
		const book = bookOf(detail, unit.file, unit, t);
		if (target) play(target);
		else if (book) read(book);
	}

	function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
		if (event.key !== "Escape" || !several || event.defaultPrevented) return;
		event.preventDefault();
		event.stopPropagation();
		stop();
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Escape from any of the buttons in it.
		<div className="@container flex flex-col gap-3" onKeyDown={onKeyDown}>
			{(row || several) && (
				<div className="sticky top-19 z-10 rounded-[18px] bg-background">
					<div className="@container rounded-[18px] bg-foreground/4">
						<m.div
							animate={{ opacity: 1, y: 0 }}
							key={several ? "several" : row?.id}
							initial={reduce ? false : { opacity: 0, y: 6 }}
							transition={{ duration: 0.26, ease: MOTION_EASE_SMOOTH }}
						>
							{several ? (
								<SeveralUnits page={page} picked={picked} onStop={stop} />
							) : (
								row && <UnitRow stop page={page} unit={row} fresh={fresh?.get(row.id)} onShare={onShare} />
							)}
						</m.div>
					</div>
				</div>
			)}
			<div className="flex min-h-8 items-center justify-between gap-4 px-1">
				<ul aria-hidden className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[12.5px] text-muted-foreground">
					{states.length > 1 &&
						states.map((state) => {
							const Glyph = TILE_GLYPH[state];
							return (
								<li key={state} className="flex items-center gap-1.5">
									<span className={cn("pointer-events-none relative isolate grid size-4.5 place-items-center overflow-hidden rounded-[6px]", TILE_TONE[state])}>
										{(state === "in_progress" || state === "downloading") && <span className="absolute inset-y-0 left-0 -z-10 w-1/2 bg-primary/45" />}
										{Glyph && <Glyph weight="bold" className="size-2.5" />}
									</span>
									{t(`series.state.${state}`, { mode })}
								</li>
							);
						})}
				</ul>
				{units.length > 1 && (
					<button
						type="button"
						data-several
						aria-pressed={several !== null}
						title={t("series.several.hint")}
						onClick={(): void => (several ? stop() : setSeveral(new Set()))}
						className={cn(
							FOCUS_RING,
							"inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-full px-3 text-[13px] font-medium text-foreground/75 transition-colors hover:bg-foreground/8 hover:text-foreground",
							several && "bg-foreground/10 text-foreground",
						)}
					>
						<ListChecksIcon aria-hidden weight="bold" className="size-4" />
						{t("library.several")}
					</button>
				)}
			</div>
			<Tooltip.Provider delay={250} side="top" sideOffset={8} preset="snappy">
				<ul ref={keys.ref} aria-label={label} onKeyDown={keys.onKeyDown} className="m-0 grid list-none grid-cols-5 gap-2 p-0 @min-[40rem]:grid-cols-10">
					{units.map((unit, index) => (
						<RightClickMenu key={unit.id} row={<li data-unit={unit.id} className="min-w-0" />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
							<UnitTile
								page={page}
								unit={unit}
								stop={index === keys.stop}
								onOpen={(): void => open(unit)}
								onStop={(): void => keys.onStop(index)}
								onPress={(event): void => press(event, unit)}
								on={several ? several.has(unit.id) : unit.id === row?.id}
							/>
						</RightClickMenu>
					))}
				</ul>
			</Tooltip.Provider>
		</div>
	);
}
