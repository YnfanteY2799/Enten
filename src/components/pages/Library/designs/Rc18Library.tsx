import { countTabs, hasTag, onTab, shelfTags, sortShelf, type ShelfTab } from "../utils/shelf.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { LIBRARY_LAYOUTS } from "../utils/choices.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, type ReactNode } from "react";
import ShelfEmpty from "../parts/ShelfEmpty.tsx";
import ShelfTabs from "../parts/ShelfTabs.tsx";
import ShelfGrid from "../parts/ShelfGrid.tsx";
import TagChips from "../parts/TagChips.tsx";

import type { ShelfDesignProps } from "./types.ts";

const TABS: ReadonlyArray<ShelfTab> = ["all", "current", "completed", "planning"];
/** Tags on one line of a normal window. */
const MOST_TAGS = 10;

/**
 * *RC-18* (F114): tabs, tags, and posters with a printed title. Collections and franchise cards join it with M21.
 *
 * @example
 * ```tsx
 * <Rc18Library {...shelf} />
 * ```
 */
export default function Rc18Library({ mode, items, tab: asked, tag, prefs, edits, onTab: setTab, onTag, onPrefs }: ShelfDesignProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const tab = TABS.includes(asked) ? asked : "all";

	// Memoized Constants
	const counts = useMemo(() => countTabs(items), [items]);
	const tags = useMemo(() => shelfTags(items, MOST_TAGS), [items]);
	const shown = useMemo(
		() =>
			sortShelf(
				items.filter((item) => onTab(item, tab) && (tag === null || hasTag(item, tag))),
				prefs.sort,
				tab,
			),
		[items, tab, tag, prefs.sort],
	);

	return (
		<ShelfTabs
			tab={tab}
			mode={mode}
			tabs={TABS}
			counts={counts}
			onTab={setTab}
			tools={
				<Segmented
					value={prefs.view}
					aria-label={t("library.view")}
					onValueChange={(view): void => onPrefs({ view })}
					options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
				/>
			}
		>
			<div className="flex flex-col gap-5">
				<TagChips tags={tags} picked={tag} onPick={onTag} />
				{shown.length > 0 ? (
					<ShelfGrid items={shown} look="rc18" layout={prefs.view} badge={prefs.unwatchedBadge} edits={edits} label={t(`library.tab.${tab}`, { mode })} />
				) : (
					<ShelfEmpty mode={mode} tab={tab} bare={false} onClear={tag === null ? undefined : (): void => onTag(null)} />
				)}
			</div>
		</ShelfTabs>
	);
}
