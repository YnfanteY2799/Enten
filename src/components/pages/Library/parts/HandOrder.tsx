import { factsText } from "../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ShelfPicture from "./ShelfPicture.tsx";
import SortLines from "./SortLines.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type HandOrderProps = {
	/** The favorites, or a whole category, in the order they are in now. */
	items: ReadonlyArray<LibraryItem>;
	/** All of them, in the new order. */
	onReorder: (seriesIds: ReadonlyArray<number>) => void;
};

/**
 * The favorites or a category as a list to put in order (F157, D-88).
 *
 * @example
 * ```tsx
 * <HandOrder items={favoritesOf(items)} onReorder={edits.orderFavorites} />
 * ```
 */
export default function HandOrder({ items, onReorder }: HandOrderProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SortLines
			onReorder={onReorder}
			hint={t("library.favorites.hint")}
			label={t("library.favorites.order")}
			lines={items.map((item) => ({
				id: item.seriesId,
				title: item.title,
				facts: factsText(item, t),
				picture: <ShelfPicture item={item} className="h-14 w-10 shrink-0 rounded-[7px] ring-1 ring-foreground/10" />,
			}))}
		/>
	);
}
