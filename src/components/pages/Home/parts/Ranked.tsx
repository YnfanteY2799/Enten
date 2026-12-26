import { itemKey, itemPath, noteText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { ROW_PAPER } from "../utils/looks.ts";
import { Arrive } from "./Entrance.tsx";
import SeriesRow from "./SeriesRow.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem, HomeBlockType } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type RankedProps = { mode: Mode; type: HomeBlockType; items: ReadonlyArray<HomeBlockItem> };

/** The ones that get a numeral as tall as their cover. */
const PODIUM = 3;

/** The numeral is printed in ink dots, thinner toward its top, as the dithered covers are. */
const INK_NUMERAL =
	"bg-[linear-gradient(to_top,var(--primary),transparent_120%),radial-gradient(var(--primary)_1.2px,transparent_1.5px)] bg-size-[100%_100%,4px_4px] bg-clip-text text-transparent";

/**
 * By place: the first three beside a numeral as tall as their cover, the others as numbered lines under them.
 *
 * @example
 * ```tsx
 * <Ranked mode="anime" type="plan_list" items={items} />
 * ```
 */
export default function Ranked({ mode, type, items }: RankedProps): ReactNode {
	// Hooks
	const words = useIntl();

	return (
		<div className="flex flex-col gap-5">
			<ol className="m-0 grid list-none gap-x-6 gap-y-4 p-0 @4xl:grid-cols-3">
				{items.slice(0, PODIUM).map((item, index) => {
					const note = noteText(item.note, mode, words);
					return (
						<Arrive key={itemKey(item)} className="min-w-0">
							<Link to={itemPath(item)} className={cn(FOCUS_RING, "group/card flex min-w-0 items-end gap-4 rounded-(--pic,18px)")}>
								<span className="flex shrink-0 items-end">
									<span
										aria-hidden
										className={cn("min-w-21 pr-1 text-right font-heading text-[10.5rem] leading-[0.76] font-bold tracking-tighter tabular-nums", INK_NUMERAL)}
									>
										{index + 1}
									</span>
									<span className="relative -ml-7 block overflow-hidden rounded-(--pic,16px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10">
										<Cover
											item={item}
											className="aspect-2/3 w-28 transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
										/>
									</span>
								</span>
								<span className="min-w-0 pb-2">
									<span title={item.title} className="line-clamp-3 font-heading text-[17px] leading-snug font-semibold text-foreground">
										{item.title}
									</span>
									{note && <span className="mt-1 block truncate text-[12.5px] text-muted-foreground tabular-nums">{note}</span>}
								</span>
							</Link>
						</Arrive>
					);
				})}
			</ol>
			{items.length > PODIUM && (
				<ol start={PODIUM + 1} className={cn(ROW_PAPER, "m-0 list-none py-2 @3xl:columns-2 @3xl:gap-x-12 [&>li]:break-inside-avoid [&>li]:border-b-0")}>
					{items.slice(PODIUM).map((item, index) => (
						<SeriesRow key={itemKey(item)} placed mode={mode} type={type} item={item} index={index + PODIUM} />
					))}
				</ol>
			)}
		</div>
	);
}
