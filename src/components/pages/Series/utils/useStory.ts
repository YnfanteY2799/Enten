import { franchiseSet, LIBRARY_KEY, libraryListOptions, seriesDetailOptions, type LibraryItem, type StoryPart } from "@/api/Library/index.ts";
import { anilistIdOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { readFlag, writeFlag } from "@/utils/functions/flags.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useMemo, useState } from "react";
import { isExtra, stateOf } from "./story.ts";

import type { SeriesPageModel } from "./useSeriesPage.ts";

type Story = {
	/** The whole line, in order. */
	line: ReadonlyArray<StoryPart>;
	/** What of it is in sight. */
	shown: ReadonlyArray<StoryPart>;
	/** Spin-offs, other versions and what is kept apart. */
	apart: ReadonlyArray<StoryPart>;
	/** Films and extras there are to hide. */
	extras: number;
	short: boolean;
	setShort: (short: boolean) => void;
	/** What the library has of a part. */
	itemOf: (part: StoryPart) => LibraryItem | undefined;
	done: number;
	/** In sight, and not in the library. */
	missing: ReadonlyArray<StoryPart>;
	/** The AniList ids in your order, or `null` for by date. Shows now. */
	arrange: (order: ReadonlyArray<number> | null) => Promise<void>;
};

/** Kept on this device, for every series. */
const SHORT_KEY = "enten.series.story.short";

/**
 * The story of a series, with what the library knows of its parts (D-88).
 *
 * @example
 * ```ts
 * const { shown, itemOf, missing } = useStory(detail);
 * ```
 */
export default function useStory({ mode, series, story }: SeriesPageModel["detail"]): Story {
	// State
	const [short, setShort] = useState<boolean>(() => readFlag(SHORT_KEY));

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data } = useQuery({ ...libraryListOptions(mode), enabled: story.length > 0 && isTauriRuntime() });

	// Memoized Constants
	const items = useMemo(() => new Map((data ?? []).map((item) => [seriesKey(item), item])), [data]);

	// Constants
	const { queryKey } = seriesDetailOptions(mode, series.seriesId ?? 0);
	const line = story.filter(({ apart }) => !apart);
	const here = seriesKey(series);
	const main = line.filter((part) => !isExtra(part, here));
	const extras = main.length > 1 ? line.length - main.length : 0;
	const shown = short && extras > 0 ? main : line;
	const itemOf = (part: StoryPart): LibraryItem | undefined => items.get(seriesKey(part.series));

	// Functions
	async function arrange(order: ReadonlyArray<number> | null): Promise<void> {
		if (order) {
			const place = (part: StoryPart): number => (part.apart ? order.length : order.indexOf(anilistIdOf(part.series)));
			client.setQueryData(queryKey, (prev) => prev && { ...prev, story: [...prev.story].sort((a, b) => place(a) - place(b)) });
		}
		try {
			await franchiseSet(series.seriesId ?? 0, { order });
		} catch (cause) {
			showToast({ key: "series-edit", tone: "error", text: t("library.edit.failed", { name: series.title, error: ipcMessage(cause, t("undo.failed")) }) });
		}
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	return {
		line,
		shown,
		extras,
		short,
		itemOf,
		arrange,
		apart: story.filter(({ apart }) => apart),
		done: shown.filter((part) => stateOf(itemOf(part)) === "done").length,
		// Until the library is read, nobody knows what is missing.
		missing: data ? shown.filter((part) => !itemOf(part) && seriesKey(part.series) !== here) : [],
		setShort: (next) => {
			setShort(next);
			writeFlag(SHORT_KEY, next);
		},
	};
}
