import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { gridClass } from "../utils/grids.ts";

import type { LibraryCard, LibrarySize } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

const COVER = "rounded-[16px]";
const SHAPE: Partial<Record<LibraryCard, string>> = {
	spine: "aspect-auto h-58 w-12 rounded-[4px]",
	ticket: "aspect-auto h-41 rounded-[16px]",
	catalogue: "aspect-auto h-49 rounded-[16px]",
};

/** The places on the shelf: all of them for spines, fewer for the wider cards. */
const PLACES = Array.from({ length: 18 }, (_, place) => place);
const WIDE_PLACES = PLACES.slice(0, 12);

/**
 * The shelf while the library is read: dithered cards where the real ones will stand.
 *
 * @example
 * ```tsx
 * <ShelfLoading look="poster" size="medium" />
 * ```
 */
export default function ShelfLoading({ look, size }: { look: LibraryCard; size: LibrarySize }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="status" aria-label={t("library.loading")} className={`mt-6 ${gridClass(look, "grid", size)}`}>
			{(look === "spine" ? PLACES : WIDE_PLACES).map((place) => (
				<DitherCard key={place} index={place} className={SHAPE[look] ?? COVER} />
			))}
		</div>
	);
}
