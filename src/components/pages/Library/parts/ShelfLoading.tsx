import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { GRID } from "./ShelfGrid.tsx";

import type { ShelfLook } from "./ShelfFace.tsx";
import type { ReactNode } from "react";

const SHAPE: Partial<Record<ShelfLook, string>> = {
	spine: "aspect-auto h-58 rounded-[6px]",
	banner: "aspect-video",
	info: "aspect-auto h-36",
	minimal: "aspect-auto h-14",
};

/**
 * The shelf while the library is read: dithered cards where the real ones will stand.
 *
 * @example
 * ```tsx
 * <ShelfLoading look="poster" hero />
 * ```
 */
export default function ShelfLoading({ look, hero }: { look: ShelfLook; hero: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="status" aria-label={t("library.loading")} className="flex flex-col gap-7">
			{hero && <DitherCard className="aspect-auto h-56 rounded-[24px]" />}
			<div className={`grid ${GRID[look]}`}>
				{Array.from({ length: look === "spine" ? 14 : 10 }, (_, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
					<DitherCard key={index} index={index} className={SHAPE[look]} />
				))}
			</div>
		</div>
	);
}
