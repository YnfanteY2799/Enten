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
			{Array.from({ length: look === "spine" ? 18 : 12 }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
				<DitherCard key={index} index={index} className={SHAPE[look] ?? COVER} />
			))}
		</div>
	);
}
