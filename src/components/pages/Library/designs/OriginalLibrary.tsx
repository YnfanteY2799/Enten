import { countTabs, hasTag, onTab, sortShelf, type ShelfTab } from "../utils/shelf.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useMemo, useState, type ReactNode } from "react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import OriginalHero from "../parts/OriginalHero.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfEmpty from "../parts/ShelfEmpty.tsx";
import ShelfTabs from "../parts/ShelfTabs.tsx";
import ShelfGrid from "../parts/ShelfGrid.tsx";
import TagChips from "../parts/TagChips.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ShelfDesignProps } from "./types.ts";

const TABS: ReadonlyArray<ShelfTab> = ["current", "completed", "planning"];
const SORTS = ["recent", "title", "size"] as const;

const CHIPS = {
	unwatched: (item: LibraryItem): boolean => item.waiting > 0,
	downloaded: (item: LibraryItem): boolean => item.onDisk > 0,
} as const;
type Chip = keyof typeof CHIPS;

/**
 * *Original* (F154): the koi pond that counts your shelf in a sentence, then the books on it.
 *
 * Why its sort is not saved: *Size* is not one of the orders the settings know, and it is a question you ask once.
 *
 * @example
 * ```tsx
 * <OriginalLibrary {...shelf} />
 * ```
 */
export default function OriginalLibrary({ mode, items, tab: asked, tag, prefs, edits, onTab: setTab, onTag, onPrefs }: ShelfDesignProps): ReactNode {
	// State
	const [sort, setSort] = useState<(typeof SORTS)[number]>("recent");
	const [chips, setChips] = useState<ReadonlyArray<Chip>>([]);

	// Hooks
	const t = useT();

	// Constants
	const tab = TABS.includes(asked) ? asked : "current";
	const filtered = tag !== null || chips.length > 0;

	// Memoized Constants
	const counts = useMemo(() => countTabs(items), [items]);
	const shown = useMemo(
		() =>
			sortShelf(
				items.filter((item) => onTab(item, tab) && (tag === null || hasTag(item, tag)) && chips.every((chip) => CHIPS[chip](item))),
				sort,
				tab,
			),
		[items, tab, tag, chips, sort],
	);

	// Functions
	function toggle(chip: Chip): void {
		setChips((prev) => (prev.includes(chip) ? prev.filter((one) => one !== chip) : [...prev, chip]));
	}

	function clear(): void {
		setChips([]);
		if (tag !== null) onTag(null);
	}

	return (
		<div className="flex flex-col gap-7">
			<OriginalHero mode={mode} items={items} counts={counts} />
			<ShelfTabs
				tab={tab}
				mode={mode}
				tabs={TABS}
				counts={counts}
				onTab={setTab}
				filters={
					<fieldset className="m-0 flex min-w-0 gap-1.5 border-0 p-0">
						<legend className="sr-only">{t("library.filter")}</legend>
						{(Object.keys(CHIPS) as Array<Chip>).map((chip) => {
							const on = chips.includes(chip);
							return (
								<button
									key={chip}
									type="button"
									aria-pressed={on}
									onClick={(): void => toggle(chip)}
									className={cn(
										FOCUS_RING,
										"h-8 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
										on ? "border-foreground bg-foreground text-background" : "border-border hover:bg-foreground/5",
									)}
								>
									{t(`library.filter.${chip}`, { mode })}
								</button>
							);
						})}
					</fieldset>
				}
				tools={
					<>
						<Segmented
							value={prefs.view === "list" ? "list" : "grid"}
							aria-label={t("library.view")}
							onValueChange={(view): void => onPrefs({ view })}
							options={(["grid", "list"] as const).map((value) => ({ value, label: t(`library.view.${value}`) }))}
						/>
						<Segmented
							value={sort}
							onValueChange={setSort}
							aria-label={t("library.sort")}
							options={SORTS.map((value) => ({ value, label: t(`library.sort.short.${value}`) }))}
						/>
					</>
				}
			>
				<div className="flex flex-col gap-5">
					{tag !== null && <TagChips tags={[]} picked={tag} onPick={onTag} />}
					{shown.length > 0 ? (
						<ShelfGrid
							look="book"
							items={shown}
							edits={edits}
							badge={prefs.unwatchedBadge}
							label={t(`library.tab.${tab}`, { mode })}
							layout={prefs.view === "list" ? "list" : "grid"}
						/>
					) : (
						<ShelfEmpty mode={mode} tab={tab} bare={false} onClear={filtered ? clear : undefined} />
					)}
				</div>
			</ShelfTabs>
		</div>
	);
}
