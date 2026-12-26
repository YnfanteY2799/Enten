import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * The page before the series is read: dithered shapes where the cover, the title and the panels will stand.
 *
 * @example
 * ```tsx
 * {isPending && <SeriesLoading />}
 * ```
 */
export default function SeriesLoading(): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="status" aria-label={t("series.loading")} className="flex flex-col gap-12 pt-28">
			<div className="flex items-end gap-8">
				<DitherCard className="aspect-auto h-73.5 w-49 shrink-0 rounded-[18px]" />
				<div className="flex flex-1 flex-col gap-4">
					<DitherCard index={1} className="aspect-auto h-16 max-w-130 rounded-2xl" />
					<DitherCard index={2} className="aspect-auto h-6 max-w-90 rounded-xl" />
					<DitherCard index={3} className="aspect-auto h-11 max-w-70 rounded-full" />
				</div>
			</div>
			<div className="grid grid-cols-[minmax(0,1fr)_340px] gap-10 max-xl:grid-cols-1">
				<DitherCard index={4} className="aspect-auto h-64 rounded-[26px]" />
				<DitherCard index={5} className="aspect-auto h-64 rounded-[26px]" />
			</div>
		</div>
	);
}
