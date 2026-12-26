import SortableItem from "@/components/pages/Home/parts/SortableItem.tsx";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, type ReactNode } from "react";
import { favoritesOf } from "../utils/shelf.ts";
import { factsText } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "./ShelfPicture.tsx";
import { Reorder } from "motion/react-m";

import type { LibraryItem } from "@/api/Library/index.ts";

type FavoritesOrderProps = {
	items: ReadonlyArray<LibraryItem>;
	/** Every favorite, in the new order. */
	onReorder: (seriesIds: ReadonlyArray<number>) => void;
};

const MOVES = [
	{ by: -1, icon: ArrowUpIcon, label: "search.plan.up" },
	{ by: 1, icon: ArrowDownIcon, label: "search.plan.down" },
] as const;

/**
 * The favorites as a list to put in order (F157): drag a line by its handle, or focus it and press Space, the arrows and Space again. The
 * arrows on each line do the same with one click. Each change is saved.
 *
 * @example
 * ```tsx
 * <FavoritesOrder items={items} onReorder={edits.orderFavorites} />
 * ```
 */
export default function FavoritesOrder({ items, onReorder }: FavoritesOrderProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Memoized Constants
	const favorites = useMemo(() => favoritesOf(items), [items]);
	const saved = favorites.map(({ seriesId }) => seriesId).join(",");
	// The library is asked again often. Only another order may take the place of the one being dragged.
	const orderIds = useMemo(() => saved.split(","), [saved]);

	// Order
	const order = useDropOrder({ orderIds, onReorder: (ids): void => onReorder(ids.map(Number)) });

	// Functions
	function move(from: number, by: -1 | 1): void {
		const ids = [...orderIds];
		const [id] = ids.splice(from, 1);
		if (id === undefined) return;
		ids.splice(from + by, 0, id);
		onReorder(ids.map(Number));
	}

	return (
		<div>
			<p className="mb-3 text-[13.5px] text-muted-foreground">{t("library.favorites.hint")}</p>
			<Reorder.Group
				as="ol"
				axis="y"
				values={order.ids}
				aria-label={t("library.favorites.order")}
				className="m-0 flex list-none flex-col rounded-[20px] border border-border/70 bg-card/60 p-2"
				{...order.groupProps}
			>
				{order.ids.map((id, index) => {
					const item = favorites.find(({ seriesId }) => String(seriesId) === id);
					if (!item) return null;
					const { title } = item;
					return (
						<SortableItem
							key={id}
							id={id}
							name={title}
							onDragEnd={order.onDragEnd}
							onDragStart={(): void => order.onDragStart(id)}
							className="flex items-center gap-3 rounded-2xl py-1.5 pr-2 hover:bg-foreground/[0.035] active:bg-card"
						>
							{(handle) => (
								<>
									{handle}
									<span aria-hidden className="w-6 text-center font-heading text-[15px] font-bold text-primary tabular-nums">
										{intl.formatNumber(index + 1)}
									</span>
									<ShelfPicture item={item} className="h-14 w-10 shrink-0 rounded-[7px] ring-1 ring-foreground/10" />
									<span className="min-w-0 flex-1">
										<span title={title} className="block truncate text-[14.5px] font-semibold">
											{title}
										</span>
										<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">{factsText(item, t)}</span>
									</span>
									{MOVES.map(({ by, icon: Icon, label }) => {
										const end = index + by < 0 || index + by >= order.ids.length;
										const name = t(label, { name: title });
										return (
											<button
												key={label}
												type="button"
												title={name}
												tabIndex={-1}
												aria-label={name}
												aria-disabled={end}
												onClick={(): void => {
													if (!end) move(index, by);
												}}
												className={cn(
													FOCUS_RING,
													"grid size-8 shrink-0 place-items-center rounded-full transition-colors",
													end ? "cursor-default text-muted-foreground/40" : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
												)}
											>
												<Icon aria-hidden weight="bold" className="size-4" />
											</button>
										);
									})}
								</>
							)}
						</SortableItem>
					);
				})}
			</Reorder.Group>
		</div>
	);
}
