import FavoritesAlcove, { IN_ALCOVE } from "./FavoritesAlcove.tsx";
import { inCategory } from "../utils/categories.ts";
import { favoritesOf, type ShelfTab } from "../utils/shelf.ts";
import ShelfEmpty from "./ShelfEmpty.tsx";
import HandOrder from "./HandOrder.tsx";
import ShelfWave from "./ShelfWave.tsx";
import ShelfGrid from "./ShelfGrid.tsx";
import ShelfKeys from "./ShelfKeys.tsx";

import type { LibraryGroup, LibraryPrefs } from "@/stores/settingsStore.ts";
import type { Category, LibraryItem } from "@/api/Library/index.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { Mode } from "@/types/common.ts";
import type { Deal } from "../utils/deal.ts";
import type { ComponentProps, ReactNode } from "react";

type ShelfBodyProps = {
	mode: Mode;
	tab: ShelfTab;
	/** The whole library of the mode. */
	items: ReadonlyArray<LibraryItem>;
	/** What the filter leaves of the tab, in order. */
	shown: ReadonlyArray<LibraryItem>;
	ids: ReadonlySet<number>;
	group: LibraryGroup;
	groups: ComponentProps<typeof ShelfGrid>["groups"];
	franchises: ComponentProps<typeof ShelfGrid>["franchises"];
	/** The category that is open. */
	category: Category | null;
	/** What the shelf is called. */
	label: string;
	/** The first favorites stand in the alcove. */
	alcove: boolean;
	/** The order is changed by hand. */
	reordering: boolean;
	selecting: boolean;
	/** The choices of the filter as text, and how many they are. */
	picks: string;
	size: number;
	deal: Deal;
	prefs: LibraryPrefs;
	edits: LibraryEdits;
	filtered: boolean;
	onClear: () => void;
	/** Picks series for the category. */
	onChoose: () => void;
};

/** The cards, the same ones while they are put in order, or why there are none. */
function ShelfCards(props: ShelfBodyProps): ReactNode {
	// Props
	const { mode, tab, items, shown, group, groups, franchises, category, label, alcove, reordering, deal, prefs, edits, filtered, onClear, onChoose } = props;

	// Constants
	const { view, cardStyle, cardSize, cardShow, unwatchedBadge } = prefs;

	if (reordering) {
		return (
			<HandOrder
				items={category ? inCategory(items, category.id) : favoritesOf(items)}
				onReorder={category ? (ids): void => edits.arrange(category, ids) : edits.orderFavorites}
			/>
		);
	}
	if (shown.length === 0) {
		return <ShelfEmpty mode={mode} tab={tab} bare={false} category={category && { name: category.name, onChoose }} onClear={filtered ? onClear : undefined} />;
	}
	// All of them can be in the alcove.
	return (
		shown.length > (alcove ? IN_ALCOVE : 0) && (
			<ShelfGrid
				by={group}
				mode={mode}
				edits={edits}
				label={label}
				layout={view}
				groups={groups}
				franchises={franchises}
				deal={deal}
				look={cardStyle[mode]}
				size={cardSize[mode]}
				show={cardShow[mode]}
				badge={unwatchedBadge}
			/>
		)
	);
}

/**
 * What stands on the shelf: the alcove of the first favorites, the cards, and the keys that work on them.
 *
 * @example
 * ```tsx
 * <ShelfBody mode="anime" tab="all" items={items} shown={shown} ids={ids} groups={groups} group="none" franchises={franchises} category={null} label="All" alcove={false} reordering={false} selecting={false} picks="" size={0} deal="below" prefs={prefs} edits={edits} filtered={false} onClear={clear} onChoose={choose} />
 * ```
 */
export default function ShelfBody(props: ShelfBodyProps): ReactNode {
	// Props
	const { mode, shown, ids, alcove, reordering, selecting, picks, size, deal, edits } = props;

	return (
		<div className="pt-6.5">
			{alcove && shown.length > 0 && <FavoritesAlcove items={shown.slice(0, IN_ALCOVE)} edits={edits} />}
			<ShelfWave filter={picks} size={size} ids={ids} deal={deal}>
				<ShelfCards {...props} />
			</ShelfWave>
			{!reordering && shown.length > 0 && <ShelfKeys mode={mode} selecting={selecting} />}
		</div>
	);
}
