import { useMemo, useState, type RefCallback } from "react";
import { fitsTwo, spreadsOf, type Size } from "./spreads.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSearchParams } from "react-router";
import useStage from "./useStage.ts";

import type { ReaderDirection, ReaderMode, ReaderPage } from "@/api/Reader/index.ts";
import type { Sitting } from "./useSitting.ts";

export type BookPages = {
	/** With the sizes that were learned. `undefined`: it is not open yet. */
	pages: ReadonlyArray<ReaderPage> | undefined;
	count: number;
	/** Where one is, from 0. */
	at: number;
	/** Someone went there. A strip also comes to another page by itself, when the window changes. */
	moved: boolean;
	/** Someone went to a page since it was opened. Before that, it does not count as read up to here. */
	turned: boolean;
	mode: ReaderMode;
	direction: ReaderDirection;
	/** Two pages side by side. */
	double: boolean;
	spreads: ReadonlyArray<ReadonlyArray<number>>;
	/** The spread that is read. */
	index: number;
	/** The pages on the screen, and the last of them. */
	shown: ReadonlyArray<number>;
	seen: number;
	/** What is on the screen is here. */
	shows: boolean;
	/** Goes on the element that the pages are drawn in. */
	room: RefCallback<HTMLElement>;
	/** How large it is. */
	stage: Size;
	goTo: (page: number, moved: boolean) => void;
	/** Someone reads on, although it is still the same page. */
	touch: () => void;
	/** How large a page is that Rust could not look at before it was here. */
	learnSize: (page: number, size: Size) => void;
};

/** `?page=` is from 1. Without it, a book goes on where it was left. */
function beginsAt(asked: string | null, left: number): number {
	return asked === null ? left : Number(asked) - 1 || 0;
}

/**
 * Where one is in the pages of a book, and which of them are on the screen. It only says so: who opened the book writes it. A light novel has none.
 *
 * @example
 * ```ts
 * const sitting = useSitting(target);
 * const { at, shown, goTo } = usePages(sitting);
 * ```
 */
export default function usePages({ session, look, arriving }: Sitting): BookPages {
	// State
	/** `null`: where it begins. */
	const [page, setPage] = useState<{ at: number; moved: boolean } | null>(null);
	const [turned, setTurned] = useState<boolean>(false);
	const [sizes, setSizes] = useState<ReadonlyMap<number, Size>>(new Map());

	// Hooks
	const [params] = useSearchParams();
	const { stage, room } = useStage();
	const { value: prefs } = useSettingsSlice("reader");

	// Memoized Constants
	const pages = useMemo(
		() =>
			session?.pages.map((page, at) => {
				const size = page.width === null ? sizes.get(at) : undefined;
				return size ? { ...page, ...size } : page;
			}),
		[session?.pages, sizes],
	);

	// Constants
	const count = pages?.length ?? 0;
	const at = Math.min(Math.max(0, page?.at ?? beginsAt(params.get("page"), session?.at ?? 0)), Math.max(0, count - 1));
	const mode = look.mode ?? session?.found.mode ?? "paged";
	const firstAlone = look.firstAlone ?? true;

	// Memoized Constants
	const double = useMemo(
		() => prefs.spreads === "double" || (prefs.spreads === "auto" && pages !== undefined && fitsTwo(pages, stage)),
		[prefs.spreads, pages, stage],
	);
	const spreads = useMemo(() => spreadsOf(pages ?? [], double, firstAlone), [pages, double, firstAlone]);

	// Constants
	const index = Math.max(
		0,
		spreads.findIndex((spread) => spread.includes(at)),
	);
	const shown = mode === "paged" ? (spreads[index] ?? [at]) : [at];
	const seen = shown[shown.length - 1] ?? 0;

	// Functions
	function touch(): void {
		setTurned(true);
	}

	function goTo(to: number, moved: boolean): void {
		if (moved) touch();
		setPage({ at: to, moved });
	}

	function learnSize(page: number, size: Size): void {
		if (pages?.[page]?.width === null && size.width > 0) setSizes((prev) => new Map(prev).set(page, size));
	}

	return {
		pages,
		count,
		at,
		moved: page?.moved ?? false,
		turned,
		mode,
		direction: look.direction ?? session?.found.direction ?? "rtl",
		double,
		spreads,
		index,
		shown,
		seen,
		shows: arriving === null || shown.every((one) => pages?.[one]?.width !== null || sizes.has(one)),
		room,
		stage,
		goTo,
		touch,
		learnSize,
	};
}
