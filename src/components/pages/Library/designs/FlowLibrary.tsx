import CardGallery from "../parts/CardGallery.tsx";
import { LIBRARY_LAYOUTS, LIBRARY_SORTS } from "../utils/choices.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { countTabs, hasTag, onTab, pickUp, sortShelf } from "../utils/shelf.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { CardsIcon } from "@phosphor-icons/react";
import { useMemo, type ReactNode } from "react";
import ShelfTabs from "../parts/ShelfTabs.tsx";
import FavoritesShelf from "../parts/FavoritesShelf.tsx";
import Select from "@/components/ui/Select.tsx";
import ShelfEmpty from "../parts/ShelfEmpty.tsx";
import ShelfGrid from "../parts/ShelfGrid.tsx";
import FlowHero from "../parts/FlowHero.tsx";
import TagChips from "../parts/TagChips.tsx";

import type { ShelfDesignProps } from "./types.ts";

/**
 * *New* (F155): the hero that follows what you point at, the favorites, and the shelf in the card style you picked.
 *
 * @example
 * ```tsx
 * <FlowLibrary {...shelf} gallery={open} onGallery={setOpen} />
 * ```
 */
export default function FlowLibrary(props: ShelfDesignProps & { gallery: boolean; onGallery: (open: boolean) => void }): ReactNode {
	// Props
	const { mode, items, tab, tag, prefs, edits, onTab: setTab, onTag, onPrefs, gallery, onGallery } = props;

	// Hooks
	const t = useT();

	// Constants
	const { view, sort, cardStyle, hoverCard, unwatchedBadge } = prefs;
	const look = cardStyle[mode];
	const sample = pickUp(items);

	// Memoized Constants
	const counts = useMemo(() => countTabs(items), [items]);
	const shown = useMemo(
		() =>
			sortShelf(
				items.filter((item) => onTab(item, tab) && (tag === null || hasTag(item, tag))),
				sort,
				tab,
			),
		[items, tab, tag, sort],
	);

	return (
		<div className="flex flex-col gap-7">
			<FlowHero items={items} edits={edits} follows={hoverCard} />
			{tab !== "favorites" && <FavoritesShelf items={items} onSeeAll={(): void => setTab("favorites")} />}
			<ShelfTabs
				tab={tab}
				mode={mode}
				counts={counts}
				onTab={setTab}
				tools={
					<>
						<label className="flex items-center gap-2 text-[13px] text-muted-foreground">
							{t("library.sort")}
							<Select
								value={sort}
								onChange={(next): void => onPrefs({ sort: next })}
								options={LIBRARY_SORTS.map((value) => ({ value, label: t(`library.sort.${value}`, { mode }) }))}
							/>
						</label>
						<Segmented
							value={view}
							aria-label={t("library.view")}
							onValueChange={(next): void => onPrefs({ view: next })}
							options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
						/>
						<button
							type="button"
							aria-expanded={gallery}
							onClick={(): void => onGallery(!gallery)}
							aria-label={t("library.card.open", { name: t(`library.card.${look}`) })}
							className={cn(
								FOCUS_RING,
								"inline-flex h-9.5 items-center gap-2 rounded-full border border-border px-3.5 text-[13.5px] font-semibold transition-colors",
								gallery ? "bg-foreground text-background" : "hover:bg-foreground/5",
							)}
						>
							<CardsIcon aria-hidden weight="bold" className="size-4" />
							{t(`library.card.${look}`)}
						</button>
					</>
				}
			>
				<div className="flex flex-col gap-5">
					{gallery && sample && (
						<CardGallery
							key={view}
							mode={mode}
							picked={look}
							layout={view}
							sample={sample}
							onClose={(): void => onGallery(false)}
							onPick={(card): void => onPrefs({ cardStyle: { ...cardStyle, [mode]: card } })}
						/>
					)}
					{tag !== null && <TagChips tags={[]} picked={tag} onPick={onTag} />}
					{shown.length > 0 ? (
						<ShelfGrid items={shown} look={look} layout={view} badge={unwatchedBadge} edits={edits} label={t(`library.tab.${tab}`, { mode })} />
					) : (
						<ShelfEmpty mode={mode} tab={tab} bare={false} onClear={tag === null ? undefined : (): void => onTag(null)} />
					)}
				</div>
			</ShelfTabs>
		</div>
	);
}
