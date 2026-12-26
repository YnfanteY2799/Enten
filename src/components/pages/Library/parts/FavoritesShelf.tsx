import { CaretRightIcon, HeartIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../utils/pointed.ts";
import { shelfPath } from "../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "./ShelfPicture.tsx";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** More than this many are on the *Favorites* tab. */
const MOST = 24;

/**
 * The favorites as a row of small covers above the shelf, in the order they were given a heart. The hero follows them too.
 *
 * @example
 * ```tsx
 * <FavoritesShelf items={items} onSeeAll={() => setTab("favorites")} />
 * ```
 */
export default function FavoritesShelf({ items, onSeeAll }: { items: ReadonlyArray<LibraryItem>; onSeeAll: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const point = usePointed((state) => state.point);

	// Constants
	const favorites = items.filter((item) => item.favorite !== null).sort((a, b) => (a.favorite ?? 0) - (b.favorite ?? 0));
	if (favorites.length === 0) return null;

	return (
		<section data-fav-shelf aria-labelledby="library-favorites">
			<div className="mb-2.5 flex items-center gap-2">
				<HeartIcon aria-hidden weight="fill" className="size-4 text-rose-600 dark:text-rose-400" />
				<h2 id="library-favorites" className="text-[14px] font-semibold">
					{t("library.tab.favorites")}
				</h2>
				<button
					type="button"
					onClick={onSeeAll}
					className={cn(FOCUS_RING, "ml-auto inline-flex items-center gap-1 rounded-md text-[13px] text-muted-foreground hover:text-foreground")}
				>
					{t("library.favorites.all")}
					<CaretRightIcon aria-hidden weight="bold" className="size-3" />
				</button>
			</div>
			<ul className="-mx-1 my-0 flex [scrollbar-width:none] list-none gap-3.5 overflow-x-auto p-1 pb-2">
				{favorites.slice(0, MOST).map((item) => (
					<li key={item.seriesId} className="w-22 shrink-0">
						<Link
							to={shelfPath(item)}
							onFocus={(): void => point(item.seriesId)}
							onPointerEnter={(event): void => {
								if (event.pointerType === "mouse") point(item.seriesId);
							}}
							className={cn(FOCUS_RING, "group/fav block rounded-[11px]")}
						>
							<ShelfPicture
								item={item}
								className="aspect-2/3 w-full rounded-[10px] ring-1 ring-foreground/10 transition-transform duration-300 ease-out group-hover/fav:-translate-y-1 motion-reduce:transform-none"
							/>
							<span title={item.title} className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug font-medium">
								{item.title}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}
