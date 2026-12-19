import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

/**
 * Page title row: mode eyebrow and "Search 探".
 *
 * @example
 * ```tsx
 * <SearchHeader mode="anime" />
 * ```
 */
export default function SearchHeader({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex items-end justify-between gap-6 pb-6">
			<div className="min-w-0">
				<div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
					{t(mode === "anime" ? "search.eyebrow.anime" : "search.eyebrow.manga")}
				</div>
				<h1 className="flex items-baseline gap-3 font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.015em] max-md:text-[30px]">
					{t("search.title")}
					<span aria-hidden className="text-[16px] font-semibold tracking-[0.3em] text-primary/80">
						探
					</span>
				</h1>
			</div>
		</div>
	);
}
