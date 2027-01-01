import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { isCard } from "../utils/sections.ts";
import SectionGrip from "./SectionGrip.tsx";

import type { Pull } from "@/components/pages/Home/utils/usePreviewDrag.ts";
import type { CalendarSectionId } from "@/stores/settingsStore.ts";
import type { PointerEvent, ReactNode } from "react";

/** Where the one that is dragged would land: before this one, or after it when it is the last. */
export type Landing = "before" | "after" | null;

type CalendarSectionProps = {
	id: CalendarSectionId;
	/** In the column beside the days. */
	isBeside: boolean;
	/** It is being dragged. */
	pull: Pull | null;
	landing: Landing;
	onGrab: (event: PointerEvent) => void;
	onStep: (by: -1 | 1) => void;
	children: ReactNode;
};

const NAMES: Readonly<Record<CalendarSectionId, string>> = {
	today: "calendar.section.today",
	days: "calendar.section.days",
	next: "calendar.next",
	planner: "planner.title",
	delays: "calendar.delays",
};

const GRIPS: Readonly<Record<CalendarSectionId, string>> = {
	today: "top-1/2 right-3 -translate-y-1/2 bg-card text-foreground/80",
	// At the end of the row of filters.
	days: "top-1 right-3",
	next: "top-3 right-3",
	planner: "top-3 right-3",
	delays: "top-3 right-3",
};

/** Cards share a row and fill it, and in the column they are under each other. The list of what comes next has a row of its own until three fit. */
function sizeClass(id: CalendarSectionId, isBeside: boolean): string {
	if (!isCard(id)) return "basis-full";
	return cn("basis-80", id === "next" && "@max-4xl/sections:basis-full", isBeside && "@min-[68rem]/sections:grow-0 @min-[68rem]/sections:basis-auto");
}

/** In the middle of the gap to its neighbour. */
function lineClass(id: CalendarSectionId, isBeside: boolean, landing: Landing): string {
	const isAfter = landing === "after";
	if (!isCard(id)) return cn("inset-x-0 h-0.5", isAfter ? "-bottom-[13px]" : "-top-[13px]");
	const upright = cn("inset-y-0 w-0.5", isAfter ? "-right-[9px]" : "-left-[9px]");
	if (!isBeside) return upright;
	return cn(
		upright,
		"@min-[68rem]/sections:inset-x-0 @min-[68rem]/sections:h-0.5 @min-[68rem]/sections:w-auto",
		isAfter ? "@min-[68rem]/sections:top-auto @min-[68rem]/sections:-bottom-[9px]" : "@min-[68rem]/sections:-top-[9px] @min-[68rem]/sections:bottom-auto",
	);
}

/**
 * A section of the Calendar with the grip that moves it in its corner.
 *
 * Trap: what is dragged moves inside its place and not with it, because the place is what the others are measured against.
 *
 * @example
 * ```tsx
 * <CalendarSection id="next" isBeside={false} pull={null} landing={null} onGrab={grab} onStep={step}><UpNext … /></CalendarSection>
 * ```
 */
export default function CalendarSection({ id, isBeside, pull, landing, onGrab, onStep, children }: CalendarSectionProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<li data-section={id} className={cn("relative min-w-0 grow", sizeClass(id, isBeside), pull !== null && "z-40")}>
			{landing !== null && <span aria-hidden data-landing className={cn("absolute z-30 rounded-full bg-primary", lineClass(id, isBeside, landing))} />}
			<div
				// It shrinks toward the pointer, or a tall one hides where it would land.
				style={pull === null ? undefined : { translate: `${String(pull.across)}px ${String(pull.by)}px`, scale: "0.6", transformOrigin: pull.origin }}
				className={cn("relative transition-[scale] duration-200 ease-out motion-reduce:transition-none", pull !== null && "cursor-grabbing")}
			>
				{pull !== null && <div aria-hidden className="absolute -inset-4 rounded-[36px] bg-card shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]" />}
				<div inert={pull !== null} className="relative">
					{children}
				</div>
				<SectionGrip name={t(NAMES[id])} className={GRIPS[id]} onGrab={onGrab} onStep={onStep} />
			</div>
		</li>
	);
}
