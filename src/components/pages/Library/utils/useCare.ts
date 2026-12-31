import { duplicatesOptions, healthOptions, libraryUnsortedOptions, type LibraryItem } from "@/api/Library/index.ts";
import { formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { extraBytes } from "./duplicates.ts";
import { useQuery } from "@tanstack/react-query";
import { useLostFiles } from "./useLost.ts";
import { lostKind } from "./lost.ts";

import type { Mode } from "@/types/common.ts";

export type CareKind = "lost" | "damaged" | "unsorted" | "duplicates";

/** Where each one is settled, in the address of the Library. `unsorted` has a page of its own (`UNSORTED_PATH`). */
export const CARE_PAGE: Record<CareKind, string> = { lost: "lost", damaged: "health", unsorted: "unsorted", duplicates: "duplicates" };

export type Care = {
	key: CareKind;
	/** Files; for duplicates, the episodes that are here more than once. */
	count: number;
	/** "3 files need a series". */
	text: string;
	/** What it is about: series, or files while they have none. */
	names: ReadonlyArray<string>;
};

/**
 * Everything in the library of a mode that needs a look, what loses you something first. What is kept on purpose or was called fine is not in it.
 *
 * @example
 * ```ts
 * const cares = useCare("anime", items);
 * ```
 */
export default function useCare(mode: Mode, items: ReadonlyArray<LibraryItem>): ReadonlyArray<Care> {
	// Hooks
	const t = useT();
	const enabled = isTauriRuntime();
	const { files: lost } = useLostFiles(mode);
	const { data: health } = useQuery({ ...healthOptions(mode), enabled });
	const { data: unsorted = [] } = useQuery({ ...libraryUnsortedOptions(mode), enabled });
	const { data: duplicates = [] } = useQuery({ ...duplicatesOptions(mode), enabled });

	// Constants
	const titles = new Map(items.map(({ seriesId, title }) => [seriesId, title]));
	const named = (rows: ReadonlyArray<{ seriesId: number }>): ReadonlyArray<string> => [...new Set(rows.flatMap(({ seriesId }) => titles.get(seriesId) ?? []))];
	const damaged = (health?.files ?? []).filter(({ fine }) => !fine);
	const twice = duplicates.filter(({ keepBoth }) => !keepBoth);

	const cares: ReadonlyArray<Care> = [
		{ key: "lost", count: lost.length, text: t("library.lost.line", { count: lost.length, kind: lostKind(lost) }), names: named(lost) },
		{ key: "damaged", count: damaged.length, text: t("settings.health.bad", { count: damaged.length }), names: named(damaged) },
		{ key: "unsorted", count: unsorted.length, text: t("library.unsorted.line", { count: unsorted.length }), names: unsorted.map(({ file }) => file.name) },
		{ key: "duplicates", count: twice.length, text: t("library.duplicates.line", { size: formatSizeBytes(extraBytes(twice)) }), names: named(twice) },
	];
	return cares.filter(({ count }) => count > 0);
}
