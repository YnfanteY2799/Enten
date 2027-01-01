import { CheckIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { stateOf, type PartState } from "../../utils/story.ts";
import SeriesCover from "../SeriesCover.tsx";
import PlanButton from "../PlanButton.tsx";

import type { LibraryItem, StoryPart } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";

type StoryTileProps = {
	mode: Mode;
	part: StoryPart;
	/** What the library has of it. */
	item: LibraryItem | undefined;
	/** The series of the page. */
	here: boolean;
	/** The end of the line. */
	last: boolean;
	/** The one Tab lands on. */
	stop: boolean;
	onStop: () => void;
	/** It is being opened, and it is being planned. */
	opening: boolean;
	planning: boolean;
	onOpen: () => void;
	onPlan: () => void;
};

const DOT: Record<PartState, string> = {
	done: "bg-primary text-primary-foreground",
	going: "bg-[linear-gradient(90deg,var(--primary)_50%,var(--background)_50%)] ring-2 ring-primary ring-inset",
	kept: "bg-background ring-2 ring-primary ring-inset",
	out: "bg-background ring-2 ring-foreground/30 ring-inset",
};

/** How far you are, in words. */
function placeText(item: LibraryItem | undefined, state: PartState, { series }: StoryPart, mode: Mode, t: IntlState["t"]): string {
	if (state === "going" && item) return t("series.story.at", { done: item.done, total: item.totalUnits ?? series.episodes ?? series.chapters ?? 0 });
	if (state === "out") return t("series.story.out");
	return t(`library.status.${state === "done" ? "completed" : (item?.status ?? "planning")}`, { mode });
}

/** Its place on the line. */
function StoryDot({ state, here, last }: { state: PartState; here: boolean; last: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<span aria-hidden className="relative mb-3 flex h-5 items-center">
			{!last && <span className={cn("absolute top-1/2 left-2 -mt-px h-0.5 w-[calc(100%+1.25rem)]", state === "done" ? "bg-primary" : "bg-foreground/18")} />}
			<span className={cn("relative grid size-5 place-items-center rounded-full", DOT[state], here && "outline-2 outline-offset-3 outline-primary/50")}>
				{state === "done" && <CheckIcon weight="bold" className="size-3" />}
			</span>
			{here && (
				<span className="relative ml-3 rounded-full bg-background px-2 text-[11.5px] leading-5 font-semibold text-primary">{t("series.story.here")}</span>
			)}
		</span>
	);
}

/**
 * One part on the line of a story (D-88): a dot that says how far you are, the cover, and the words for it.
 *
 * @example
 * ```tsx
 * <StoryTile mode="anime" part={part} item={itemOf(part)} here={false} last={false} stop onStop={…} opening={false} planning={false} onOpen={…} onPlan={…} />
 * ```
 */
export default function StoryTile(props: StoryTileProps): ReactNode {
	// Props
	const { mode, part, item, here, last, stop, onStop, opening, planning, onOpen, onPlan } = props;
	const { series, relation } = part;

	// Hooks
	const t = useT();

	// Constants
	const state = stateOf(item);
	const facts = [series.format && t("library.format", { format: series.format }), series.year].filter(Boolean).join(" · ");
	const place = placeText(item, state, part, mode, t);

	return (
		<li className="group/tile relative min-w-0" data-story-part={state}>
			<StoryDot state={state} here={here} last={last} />
			<div className="relative">
				<button
					type="button"
					data-shelf-link
					aria-busy={opening}
					onClick={onOpen}
					onFocus={onStop}
					tabIndex={stop ? 0 : -1}
					aria-current={here ? "page" : undefined}
					className={cn(FOCUS_RING, "group/rel block w-full rounded-[16px] text-left")}
				>
					<SeriesCover
						series={series}
						className={cn(
							"aspect-2/3 w-full rounded-[16px] shadow-none transition-[translate,opacity,filter] duration-200 ease-out group-hover/tile:-translate-y-1 group-focus-visible/rel:-translate-y-1 motion-reduce:transition-none",
							state === "out" && "opacity-55 saturate-50 group-hover/tile:opacity-100 group-hover/tile:saturate-100",
							opening && "opacity-40",
						)}
					/>
					<span title={series.title} className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold">
						{series.title}
					</span>
					<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>
					<span className={cn("block truncate text-[12.5px] tabular-nums", state === "out" ? "text-muted-foreground" : "font-medium text-foreground")}>
						{place}
					</span>
					{relation !== "" && <span className="sr-only">{t("series.relation", { relation })}</span>}
				</button>
				{state === "out" && !here && <PlanButton always title={series.title} busy={planning} onPlan={onPlan} />}
			</div>
		</li>
	);
}
