import { itemKey, itemPath, noteText } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import SeriesInfo from "./SeriesInfo.tsx";
import { Arrive } from "./Entrance.tsx";
import { Link } from "react-router";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

type ShelfProps = {
	mode: Mode;
	items: ReadonlyArray<HomeBlockItem>;
	/** The order is yours: each spine carries its place. */
	placed: boolean;
};

/** Books are not all as tall. By place, so a shelf looks the same every time. */
const HEIGHTS = ["h-56", "h-52", "h-58", "h-54", "h-50"] as const;

/**
 * The *Spine* card style: a shelf of books, both names down each back, in the colour of its cover. The one you point at or reach with the
 * keyboard is pulled out a little and shown beside the shelf, starting with the first.
 *
 * Why the colours are mixed with black: a cover's colour can be anything, and the names on it are white.
 *
 * @example
 * ```tsx
 * <Shelf mode="manga" items={items} placed={false} />
 * ```
 */
export default function Shelf({ mode, items, placed }: ShelfProps): ReactNode {
	// State
	const [picked, setPicked] = useState<string | null>(null);

	// Hooks
	const words = useIntl();

	// Constants
	const at = Math.max(
		0,
		items.findIndex((item) => itemKey(item) === picked),
	);
	const shown = items[at];

	return (
		<div className="flex flex-col gap-5 @4xl:flex-row @4xl:items-end @4xl:gap-8">
			<ul className="m-0 flex min-w-0 flex-1 list-none flex-wrap items-end gap-x-1.5 gap-y-5 border-b-4 border-foreground/12 px-2 pt-2">
				{items.map((item, index) => {
					const { native, title, progress } = item;
					const note = noteText(item.note, mode, words);
					const color = item.color ?? "var(--primary)";
					const key = itemKey(item);
					const pull = (): void => setPicked(key);
					return (
						<Arrive key={key} className="max-w-20 min-w-13 flex-1">
							<Link
								to={itemPath(item)}
								onFocus={pull}
								onPointerEnter={pull}
								aria-label={[title, note].filter(Boolean).join(", ")}
								style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${color} 50%, black), color-mix(in oklab, ${color} 32%, black))` }}
								className={cn(
									FOCUS_RING,
									HEIGHTS[index % HEIGHTS.length],
									"relative flex w-full flex-col items-center gap-2 overflow-hidden rounded-t-[7px] rounded-b-[2px] px-1.5 pt-3 pb-2.5 text-white",
									"shadow-[inset_3px_0_0_rgb(255_255_255/0.14),inset_-3px_0_0_rgb(0_0_0/0.2)] transition-transform duration-300 ease-out motion-reduce:transition-none",
									index === at && "-translate-y-2",
								)}
							>
								<span aria-hidden className="flex min-h-0 w-full flex-1 flex-row-reverse justify-center gap-1 [writing-mode:horizontal-tb]">
									<span className="max-h-full overflow-hidden font-heading text-[14px] leading-tight font-bold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">
										{native ?? title}
									</span>
									{native && native !== title && (
										<span className="max-h-full overflow-hidden text-[10.5px] leading-tight text-ellipsis whitespace-nowrap text-white/85 [writing-mode:vertical-rl]">
											{title}
										</span>
									)}
								</span>
								{placed && (
									<span aria-hidden className="font-heading text-[14px] leading-none font-bold tabular-nums">
										{index + 1}
									</span>
								)}
								{progress !== undefined && (
									<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
										<span className="block h-full origin-left bg-white" style={{ transform: `scaleX(${progress})` }} />
									</span>
								)}
							</Link>
						</Arrive>
					);
				})}
			</ul>
			{shown && (
				<div className="w-full shrink-0 @4xl:w-88">
					<SeriesInfo mode={mode} item={shown} place={placed ? at + 1 : undefined} />
				</div>
			)}
		</div>
	);
}
