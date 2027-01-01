import { EyeIcon } from "@phosphor-icons/react";
import { MoreButton, RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import useStill from "../utils/still.ts";
import { unitLabel } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useReducedMotion } from "motion/react";
import UnitAction from "./UnitAction.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import UnitCheck from "./UnitCheck.tsx";
import UnitMenu from "./UnitMenu.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import EpisodePicture from "./EpisodePicture.tsx";
import EpisodeWords from "./EpisodeWords.tsx";

import type { PointerEvent, ReactNode } from "react";
import type { Fresh } from "../utils/unitFresh.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";

type EpisodeCardProps = {
	page: SeriesPageModel;
	unit: Unit;
	/** Its last news, in the place of its date. */
	fresh?: Fresh;
	index: number;
	/** The card Tab lands on. */
	stop: boolean;
	onStop: (index: number) => void;
	onShare: (file: LibraryFile) => void;
};

/**
 * One episode or chapter: its picture with the number, the mark that says it is watched, and what can be done with it at once. Pressing
 * the card points the release picker at it.
 *
 * @example
 * ```tsx
 * <EpisodeCard page={page} unit={unit} index={0} stop onStop={keys.onStop} onShare={setSharing} />
 * ```
 */
export default function EpisodeCard({ page, unit, fresh, index, stop, onStop, onShare }: EpisodeCardProps): ReactNode {
	// Hooks
	const t = useT();
	const { hidden } = useStill(page.detail.series, unit, page.shield.hides("picture", page.asSpoiler(unit)));
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { detail, selected, select } = page;
	const { series, mode } = detail;
	const { id, state } = unit;
	const veiled = unit.title !== null && page.shield.hides("title", page.asSpoiler(unit));
	const label = unitLabel(unit, t);
	const current = selected?.id === id;
	const tabIndex = stop ? 0 : -1;

	// Functions
	/** The picture leans away from the pointer. */
	function onPointerMove({ currentTarget, clientX, clientY }: PointerEvent<HTMLElement>): void {
		if (reduce) return;
		const box = currentTarget.getBoundingClientRect();
		currentTarget.style.setProperty("--lean-x", String(-(((clientX - box.left) / box.width) * 2 - 1)));
		currentTarget.style.setProperty("--lean-y", String(-(((clientY - box.top) / box.height) * 2 - 1)));
	}

	return (
		<RightClickMenu row={<li data-unit={id} className="relative min-w-0" />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
			<div onPointerMove={onPointerMove} className="group/ep relative [--lean-x:0] [--lean-y:0]">
				<button
					type="button"
					data-shelf-link
					tabIndex={tabIndex}
					aria-pressed={current}
					onFocus={(): void => onStop(index)}
					onClick={(): void => select(unit, true)}
					className="peer block w-full rounded-[18px] text-left outline-none"
				>
					<EpisodePicture page={page} unit={unit} current={current} />
					{/* The number is on the picture, so without a title the date stands alone. */}
					<span className="sr-only">
						{label}, {t(`series.state.${state}`, { mode })}.
					</span>
					<EpisodeWords page={page} unit={unit} label={label} veiled={veiled} fresh={fresh} />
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
						<UnitAction onArt page={page} unit={unit} tabIndex={tabIndex} />
					</span>
				</span>
			</div>
		</RightClickMenu>
	);
}
