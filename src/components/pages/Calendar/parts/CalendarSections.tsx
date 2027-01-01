import { useSettingsSlice, type CalendarSectionId } from "@/stores/settingsStore.ts";
import { arrangementOf, isCard, stepped, withMoved, type CalendarPlace } from "../utils/sections.ts";
import usePreviewDrag, { nextOf, type Spot } from "@/components/pages/Home/utils/usePreviewDrag.ts";
import CalendarSection, { type Landing } from "./CalendarSection.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

import type { CalendarView } from "../utils/shown.ts";

type CalendarSectionsProps = {
	/** Each has an arrangement of its own. */
	view: CalendarView;
	/** Over the days and the column beside them, as wide as both. */
	filters: ReactNode;
	/** Those without anything to show are left out, and keep their place for when they have. */
	sections: Readonly<Record<CalendarSectionId, ReactNode>>;
};

const SIDE_WIDTH = "@min-[68rem]/sections:w-72 @7xl/sections:w-80";

/**
 * The parts of the Calendar where the user put them (`calendar.layouts`, by view): under each other, and cards also in a column beside the
 * days. Each has a grip to move it, and every drop is saved.
 *
 * Trap: the column is part of the section of the days, so it goes along when they are moved. Where there is no room it is under them.
 *
 * @example
 * ```tsx
 * <CalendarSections view="week" filters={<CalendarFilters … />} sections={{ today, days, next, planner: null, delays: null }} />
 * ```
 */
export default function CalendarSections({ view, filters, sections }: CalendarSectionsProps): ReactNode {
	// Refs
	const listRef = useRef<HTMLUListElement>(null);
	/** What scrolls: a section that is held near its edge moves it along. */
	const frameRef = useRef<HTMLElement | null>(null);
	/** Moved by the keyboard: its grip gets the focus back, because moving it in the page takes the focus away. */
	const steppedRef = useRef<CalendarSectionId | null>(null);

	// Hooks
	const t = useT();
	const { value, patch } = useSettingsSlice("calendar");

	// Constants
	const all = arrangementOf(value.layouts[view], view);
	const main = all.main.filter((id) => Boolean(sections[id]));
	const side = all.side.filter((id) => Boolean(sections[id]));
	const places: ReadonlyArray<string> = [...main, "main-end", ...side, "side-end"];
	const order = places.join(",");

	// Dependant Hooks
	const { drag, grab } = usePreviewDrag({ frameRef, scale: 1, ids: places, placeAt, onDrop: place });

	// Constants
	const moves = drag !== null && drag.before !== nextOf(places, drag.id);
	/** Nothing is beside the days yet, and what is held could be. */
	const isOpening = drag !== null && side.length === 0 && isCard(drag.id);

	// Functions
	function boxOf(selector: string): DOMRect | undefined {
		return listRef.current?.querySelector(selector)?.getBoundingClientRect();
	}

	/** The column when it is over it, and otherwise a place of the page. */
	function placeAt({ id, x, y }: Spot): string {
		const column = isCard(id) ? boxOf("[data-side]") : undefined;
		const isOver = column !== undefined && column.width > 0 && x >= column.left && y >= column.top && y < column.bottom;
		const isColumn = column !== undefined && column.left > (boxOf("[data-section=days]")?.left ?? 0) + 1;
		const found = (isOver ? side : main).find((one) => {
			const box = one === id ? undefined : boxOf(`[data-section=${one}]`);
			if (!box) return false;
			// Cards that share their row are before or after it; anything else is over or under it.
			if (!isCard(one) || (isOver && isColumn)) return y < box.top + box.height / 2;
			return y < box.top || (y < box.bottom && x < box.left + box.width / 2);
		});
		return found ?? (isOver ? "side-end" : "main-end");
	}

	function place(id: string, before: string | null): void {
		const moved = [...main, ...side].find((one) => one === id);
		if (moved && before !== null) patch({ layouts: { ...value.layouts, [view]: withMoved(all, moved, before as CalendarPlace) } });
	}

	function step(id: CalendarSectionId, by: -1 | 1): void {
		const before = stepped({ main, side }, id, by);
		if (before === null) return;
		steppedRef.current = id;
		place(id, before);
	}

	function landingAt(id: CalendarSectionId, list: ReadonlyArray<CalendarSectionId>, end: CalendarPlace): Landing {
		if (!moves) return null;
		if (drag.before === id) return "before";
		return drag.before === end && id === list[list.length - 1] ? "after" : null;
	}

	function renderSection(id: CalendarSectionId, list: ReadonlyArray<CalendarSectionId>, end: CalendarPlace): ReactNode {
		return (
			<CalendarSection
				key={id}
				id={id}
				isBeside={end === "side-end"}
				landing={landingAt(id, list, end)}
				pull={drag?.id === id ? drag.pull : null}
				onStep={(by): void => step(id, by)}
				onGrab={(event): void => grab(event, id)}
			>
				{id === "days" ? renderDays() : sections[id]}
			</CalendarSection>
		);
	}

	function renderDays(): ReactNode {
		return (
			<div className="flex flex-col gap-5">
				{filters}
				<div className="relative gap-5 @min-[68rem]/sections:flex">
					<div className="min-w-0 flex-1">{sections.days}</div>
					{side.length > 0 && (
						<ul
							data-side
							aria-label={t("calendar.side")}
							className={cn(
								"m-0 flex shrink-0 list-none flex-wrap items-start gap-4 p-0 @max-[68rem]/sections:mt-6 @min-[68rem]/sections:flex-col @min-[68rem]/sections:flex-nowrap @min-[68rem]/sections:items-stretch",
								SIDE_WIDTH,
							)}
						>
							{side.map((id) => renderSection(id, side, "side-end"))}
						</ul>
					)}
					{isOpening && (
						<div
							aria-hidden
							data-side
							className={cn(
								"absolute inset-y-0 right-0 z-30 hidden rounded-3xl border-2 border-dashed @min-[68rem]/sections:block",
								drag.before === "side-end" ? "border-primary bg-primary/15" : "border-foreground/25 bg-card/60",
								SIDE_WIDTH,
							)}
						/>
					)}
				</div>
			</div>
		);
	}

	// Effects
	useEffect(() => {
		frameRef.current = listRef.current?.closest("main") ?? null;
	}, []);

	useEffect(() => {
		void order;
		const grip = listRef.current?.querySelector<HTMLElement>(`[data-section="${String(steppedRef.current)}"] > div > button`);
		steppedRef.current = null;
		grip?.focus({ preventScroll: true });
		grip?.scrollIntoView({ block: "nearest" });
	}, [order]);

	return (
		<div className="@container/sections">
			<ul ref={listRef} aria-label={t("calendar.sections")} className="m-0 flex list-none flex-wrap items-start gap-x-4 gap-y-6 p-0">
				{main.map((id) => renderSection(id, main, "main-end"))}
			</ul>
		</div>
	);
}
