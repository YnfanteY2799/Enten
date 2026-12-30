import { useCallback, useEffect, useMemo, useRef } from "react";
import { unitName, watchText } from "@/components/pages/Library/utils/words.ts";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { BooksIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import useGoOn from "@/components/pages/Library/utils/useGoOn.ts";
import { goOnOf } from "@/components/pages/Library/utils/play.ts";
import { plain } from "@/components/pages/Library/utils/filter.ts";
import { libraryListOptions } from "@/api/Library/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";

import type { CommandItem } from "@/components/ui/animated/overlay/palette/utils/utils.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

/** One letter fits half the library. */
const LEAST_LETTERS = 2;
const MOST_SERIES = 6;
/** The first ones also say how they go on. */
const MOST_TO_PLAY = 2;

/** 3: a title begins with it. 2: a word does. 1: it is somewhere in the titles. 0: it is not. */
function fit(names: ReadonlyArray<string>, query: string): number {
	if (names.some((name) => name.startsWith(query))) return 3;
	if (names.some((name) => name.includes(` ${query}`))) return 2;
	const all = names.join("\n");
	return query.split(/\s+/).every((word) => all.includes(word)) ? 1 : 0;
}

/**
 * The series of the library for the command list (Ctrl K): *frieren* finds it by any of its titles, to open it or to go on with it.
 *
 * What is hidden is not in `library_list`, so it is not found here either.
 *
 * @example
 * ```tsx
 * const search = useSeriesSearch(mode, open);
 * <CommandPalette search={search} />
 * ```
 */
export default function useSeriesSearch(mode: Mode, open: boolean): (query: string) => ReadonlyArray<CommandItem> {
	// Refs
	/** Of this render, so what is found is not looked for again because of it. */
	const goOnRef = useRef<(item: LibraryItem) => void>(() => undefined);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const goOn = useGoOn();
	const { data } = useQuery({ ...libraryListOptions(mode), enabled: open && isTauriRuntime() });

	// Memoized Constants
	const known = useMemo(
		() =>
			(data ?? []).map((item) => {
				const { title, titleUser, titleEnglish, titleRomaji, titleNative } = item;
				return { item, names: [title, titleUser, titleEnglish, titleRomaji, titleNative].flatMap((name) => (name ? [plain(name)] : [])) };
			}),
		[data],
	);

	// Memoized Functions
	const search = useCallback(
		(typed: string): ReadonlyArray<CommandItem> => {
			const query = plain(typed.trim());
			if (query.length < LEAST_LETTERS) return [];
			const group = t("nav.library");
			return known
				.map(({ item, names }) => ({ item, how: fit(names, query) }))
				.filter(({ how }) => how > 0)
				.sort((a, b) => b.how - a.how || (b.item.lastActivityAt ?? 0) - (a.item.lastActivityAt ?? 0))
				.slice(0, MOST_SERIES)
				.flatMap(({ item }, at) => {
					const { seriesId, title, cover, next } = item;
					const way = at < MOST_TO_PLAY ? goOnOf(item) : null;
					const opens: CommandItem = {
						group,
						label: title,
						icon: BooksIcon,
						id: `series-${seriesId}`,
						image: cover ?? undefined,
						onSelect: (): void => void navigate(seriesPath(seriesId)),
					};
					if (!next || !way || way.kind === "here") return [opens];
					const plays: CommandItem = {
						group,
						id: `series-go-${seriesId}`,
						icon: way.kind === "play" ? PlayIcon : MagnifyingGlassIcon,
						onSelect: (): void => goOnRef.current(item),
						label: `${way.kind === "play" ? watchText(next, t) : t("library.hero.find", { unit: unitName(next, t) })} · ${title}`,
					};
					return [opens, plays];
				});
		},
		[known, navigate, t],
	);

	// Effects
	useEffect(() => {
		goOnRef.current = goOn;
	});

	return search;
}
