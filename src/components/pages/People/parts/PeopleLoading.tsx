import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * Dithered cards where the people will stand; with `profile`, the top of a profile over them.
 *
 * @example
 * ```tsx
 * {isPending && <PeopleLoading />}
 * ```
 */
export default function PeopleLoading({ profile = false }: { profile?: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="status" aria-label={t("people.loading")}>
			{profile && (
				<div className="mb-12 flex items-end gap-6 pt-32 max-md:pt-24">
					<DitherCard className="aspect-square size-32 shrink-0 rounded-full max-md:size-24" />
					<DitherCard index={1} className="aspect-auto h-14 max-w-110 flex-1 rounded-2xl" />
				</div>
			)}
			<div className="grid grid-cols-3 gap-3 max-xl:grid-cols-2 max-md:grid-cols-1">
				{Array.from({ length: 9 }, (_, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
					<DitherCard key={index} index={index + 2} className="aspect-auto h-19 rounded-2xl" />
				))}
			</div>
		</div>
	);
}
