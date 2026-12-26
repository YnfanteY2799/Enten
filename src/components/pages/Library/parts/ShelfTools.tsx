import { ArrowsDownUpIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { LIBRARY_LAYOUTS, LIBRARY_SORTS } from "../utils/choices.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";
import FilterMenu from "./FilterMenu.tsx";
import FindField from "./FindField.tsx";

import type { LibraryPrefs, LibrarySort } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ShelfFilter } from "../utils/filter.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ShelfToolsProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	onFilter: (next: Partial<ShelfFilter>) => void;
	prefs: LibraryPrefs;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
	/** The favorites have an order of their own. `null` on the other tabs. */
	own: { on: boolean; onChange: (on: boolean) => void } | null;
	/** *Change order*, while there is something to order. */
	ordering: { on: boolean; onChange: (on: boolean) => void } | null;
	cards: { open: boolean; onChange: (open: boolean) => void };
};

const PILL = cn(
	FOCUS_RING,
	"inline-flex h-9.5 shrink-0 items-center gap-2 rounded-full border border-border px-3.5 text-[13.5px] font-semibold transition-colors",
);
const PILL_OFF = "hover:bg-foreground/5";
const PILL_ON = "border-foreground bg-foreground text-background";

/**
 * The second line of the bar: find and filter on the left, how the shelf looks on the right.
 *
 * @example
 * ```tsx
 * <ShelfTools mode="anime" items={items} filter={filter} onFilter={change} prefs={prefs} onPrefs={patch} own={null} ordering={null} cards={cards} />
 * ```
 */
export default function ShelfTools(props: ShelfToolsProps): ReactNode {
	// Props
	const { mode, items, filter, onFilter, prefs, onPrefs, own, ordering, cards } = props;

	// Hooks
	const t = useT();

	return (
		<div className="flex w-full flex-wrap items-center gap-2">
			<FindField value={filter.query} onChange={(query): void => onFilter({ query })} className="min-w-56 flex-1 sm:max-w-88" />
			<FilterMenu mode={mode} items={items} filter={filter} onChange={onFilter} className={cn(PILL, PILL_OFF)} />
			<div className="ml-auto flex flex-wrap items-center gap-2">
				<label className="flex items-center gap-2 text-[13px] text-muted-foreground">
					{t("library.sort")}
					<Select<LibrarySort | "mine">
						value={own?.on ? "mine" : prefs.sort}
						onChange={(next): void => {
							own?.onChange(next === "mine");
							if (next !== "mine") onPrefs({ sort: next });
						}}
						options={[
							...(own ? [{ value: "mine" as const, label: t("library.sort.mine") }] : []),
							...LIBRARY_SORTS.map((value) => ({ value, label: t(`library.sort.${value}`, { mode }) })),
						]}
					/>
				</label>
				<Segmented
					value={prefs.view}
					aria-label={t("library.view")}
					onValueChange={(view): void => onPrefs({ view })}
					options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
				/>
				{ordering && (
					<button
						type="button"
						aria-pressed={ordering.on}
						onClick={(): void => ordering.onChange(!ordering.on)}
						className={cn(PILL, ordering.on ? PILL_ON : PILL_OFF)}
					>
						<ArrowsDownUpIcon aria-hidden weight="bold" className="size-4" />
						{t("library.favorites.order")}
					</button>
				)}
				<button
					type="button"
					data-edit-cards
					aria-expanded={cards.open}
					onClick={(): void => cards.onChange(!cards.open)}
					className={cn(PILL, cards.open ? PILL_ON : PILL_OFF)}
				>
					<SlidersHorizontalIcon aria-hidden weight="bold" className="size-4" />
					{t("library.cards.title")}
				</button>
			</div>
		</div>
	);
}
