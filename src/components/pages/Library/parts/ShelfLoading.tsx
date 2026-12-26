import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { gridClass } from "./ShelfGrid.tsx";

import type { LibraryCard, LibrarySize } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

const SHAPE: Partial<Record<LibraryCard, string>> = {
	book: "aspect-3/4",
	spine: "aspect-auto h-[var(--spine,14.5rem)] rounded-[6px]",
	banner: "aspect-video",
	info: "aspect-auto h-36",
	minimal: "aspect-auto h-14",
};

/**
 * The page while the library is read: dithered cards where the hero and the real ones will stand.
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
		<div role="status" aria-label={t("library.loading")} className="flex flex-col gap-7">
			<DitherCard className="aspect-auto h-96 rounded-3xl" />
			<div className={gridClass(look, "grid", size)}>
				{Array.from({ length: look === "spine" ? 14 : 10 }, (_, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
					<DitherCard key={index} index={index} className={SHAPE[look]} />
				))}
			</div>
		</div>
	);
}
