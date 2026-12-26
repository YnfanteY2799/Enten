import { itemKey, itemPath, noteText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import useSize from "../utils/useSize.ts";
import { Arrive } from "./Entrance.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** The narrowest a tile gets, the tallest, and the room between two, in pixels. */
const NARROW = 110;
const TALL = 264;
const GAP = 3;

/** How many go in each row: as even as they can be, so no row ends in a hole. */
function rowsOf(count: number, width: number): Array<number> {
	const most = width === 0 ? 6 : Math.max(2, Math.floor(width / NARROW));
	const rows = Math.ceil(count / Math.min(most, 8));
	return Array.from({ length: rows }, (_, row) => Math.floor(count / rows) + (row < count % rows ? 1 : 0));
}

/**
 * Covers edge to edge, for looking around in many at once. The name comes up under the pointer or the focus, and stays up where there is no
 * pointer to do that.
 *
 * @example
 * ```tsx
 * <Mosaic mode="manga" items={items} />
 * ```
 */
export default function Mosaic({ mode, items }: { mode: Mode; items: ReadonlyArray<HomeBlockItem> }): ReactNode {
	// Hooks
	const words = useIntl();
	const [ref, { width }] = useSize<HTMLUListElement>();

	// Constants
	const rows = rowsOf(items.length, width);
	const height = Math.min(TALL, Math.round(((width || 900) / (rows[0] ?? 1)) * 1.42));
	const inRow = rows.flatMap((count) => Array.from({ length: count }, () => count));

	return (
		<ul ref={ref} style={{ gap: GAP }} className="m-0 flex list-none flex-wrap overflow-hidden rounded-(--pic,22px) p-0">
			{items.map((item, index) => {
				const count = inRow[index] ?? 1;
				const note = noteText(item.note, mode, words);
				return (
					<Arrive key={itemKey(item)} style={{ height, flexBasis: `calc(${100 / count}% - ${GAP}px)` }} className="min-w-0 grow">
						<Link
							to={itemPath(item)}
							className={cn(FOCUS_RING, "group/card relative isolate flex size-full items-end overflow-hidden focus-visible:-outline-offset-4")}
						>
							<Cover
								item={item}
								wide={width / count > height * 1.2}
								className="absolute inset-0 -z-10 transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
							/>
							<span
								className={cn(
									"flex max-h-full w-full flex-col bg-linear-to-t from-black/90 via-black/65 to-transparent px-3 pt-10 pb-3 text-white transition-opacity duration-200",
									"opacity-0 group-hover/card:opacity-100 group-focus-visible/card:opacity-100 pointer-coarse:opacity-100",
								)}
							>
								<span className="line-clamp-2 text-[13px] leading-snug font-semibold">{item.title}</span>
								{note && <span className="mt-0.5 truncate text-[12px] text-white/85 tabular-nums">{note}</span>}
							</span>
							{item.progress !== undefined && item.progress > 0 && (
								<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-black/45">
									<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${item.progress})` }} />
								</span>
							)}
						</Link>
					</Arrive>
				);
			})}
		</ul>
	);
}
