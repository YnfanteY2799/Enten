import { CheckIcon, ClockIcon, HardDriveIcon, type Icon } from "@phosphor-icons/react";
import { RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { MARK_TONE } from "../utils/marks.ts";
import { unitLabel } from "../utils/words.ts";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import UnitMenu from "./UnitMenu.tsx";
import UnitRow from "./UnitRow.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { UnitState } from "@/api/Library/index.ts";

type UnitNumbersProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	label: string;
	onShare: (file: LibraryFile) => void;
};

/** Each state looks different without its colour too. */
const TONE: Record<UnitState, string> = {
	watched: "bg-primary/18 text-foreground/75 hover:bg-primary/30",
	in_progress: "bg-foreground/12 hover:bg-foreground/20",
	on_disk: "bg-foreground/12 hover:bg-foreground/20",
	downloading: "bg-foreground/6 hover:bg-foreground/14",
	missing: "border border-dashed border-foreground/30 text-muted-foreground hover:border-foreground/60 hover:text-foreground",
	upcoming: "text-muted-foreground hover:bg-foreground/6",
};

const GLYPH: Partial<Record<UnitState, Icon>> = { watched: CheckIcon, on_disk: HardDriveIcon, upcoming: ClockIcon };

function Tile({ page, unit, stop, onStop, onLook }: { page: SeriesPageModel; unit: Unit; stop: boolean; onStop: () => void; onLook: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const coming = useUnitFraction(unit.download);

	// Constants
	const { id, state, number, progress, marker, skipped } = unit;
	const next = page.next?.id === id;
	const part = state === "in_progress" ? (progress?.fraction ?? 0) : state === "downloading" ? coming : 0;
	const Glyph = GLYPH[state];

	return (
		<button
			type="button"
			data-shelf-link
			tabIndex={stop ? 0 : -1}
			onPointerEnter={onLook}
			aria-pressed={page.selected?.id === id}
			onClick={(): void => page.select(unit, true)}
			onFocus={(): void => {
				onStop();
				onLook();
			}}
			className={cn(
				FOCUS_RING,
				"relative isolate grid h-12 w-full place-items-center overflow-hidden rounded-[14px] font-heading text-[18px] leading-none font-semibold tabular-nums transition-colors motion-reduce:transition-none",
				next && part === 0 ? "bg-primary text-primary-foreground hover:bg-primary/90" : TONE[state],
				skipped && "opacity-60",
				page.selected?.id === id && "ring-2 ring-foreground",
			)}
		>
			{part > 0 && <span aria-hidden className="absolute inset-0 -z-10 origin-left bg-primary/45" style={{ transform: `scaleX(${String(part)})` }} />}
			<span aria-hidden>{number}</span>
			{Glyph && !next && <Glyph aria-hidden weight="bold" className="absolute top-1.5 right-1.5 size-2.5 opacity-75" />}
			{marker && marker !== "canon" && <span aria-hidden className={cn("absolute inset-x-3 bottom-1 h-0.75 rounded-full", MARK_TONE[marker].bar)} />}
			<span className="sr-only">
				{unitLabel(unit, t)}, {next ? t("series.state.next") : t(`series.state.${state}`, { mode: page.detail.mode })}
				{marker && `, ${t("series.marks.kind", { kind: marker })}`}
			</span>
		</button>
	);
}

/**
 * Episodes or chapters as numbers, for a long series: many of them at once, each in the look of its state. The one under the pointer, or else
 * the picked one, is above them as a row, with all that can be done with it.
 *
 * @example
 * ```tsx
 * <UnitNumbers page={page} units={shown} label="Episodes" onShare={setSharing} />
 * ```
 */
export default function UnitNumbers({ page, units, label, onShare }: UnitNumbersProps): ReactNode {
	// Hooks
	const keys = useShelfKeys(units.length);

	// State
	const [looked, setLooked] = useState<number | null>(null);

	// Constants
	const shown = units.find((unit) => unit.id === looked) ?? units.find((unit) => unit.id === page.selected?.id) ?? units[0];

	return (
		<div className="flex flex-col gap-3">
			{shown && (
				<div className="@container rounded-[20px] bg-foreground/4 p-1">
					<UnitRow stop page={page} unit={shown} onShare={onShare} />
				</div>
			)}
			<ul
				ref={keys.ref}
				aria-label={label}
				onKeyDown={keys.onKeyDown}
				onPointerLeave={(): void => setLooked(null)}
				className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2 p-0"
			>
				{units.map((unit, index) => (
					<RightClickMenu key={unit.id} row={<li />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
						<Tile page={page} unit={unit} stop={index === keys.stop} onStop={(): void => keys.onStop(index)} onLook={(): void => setLooked(unit.id)} />
					</RightClickMenu>
				))}
			</ul>
		</div>
	);
}
