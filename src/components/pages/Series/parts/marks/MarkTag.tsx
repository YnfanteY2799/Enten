import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { MARK_TONE } from "../../utils/marks.ts";

import type { UnitMarker } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * What an episode is, in its colour: canon, mixed, filler or recap (F76).
 *
 * @example
 * ```tsx
 * <MarkTag marker="filler" />
 * ```
 */
export default function MarkTag({ marker, className }: { marker: UnitMarker; className?: string }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[12px] font-semibold", MARK_TONE[marker].tag, className)}>
			{t("series.marks.kind", { kind: marker })}
		</span>
	);
}
