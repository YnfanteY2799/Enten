import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitName } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * The badge of *RC-18* and *Original*: which unit is waiting on this computer, "E19 ready". Nothing when the next one is not here.
 *
 * @example
 * ```tsx
 * <ReadyBadge item={item} className="absolute top-2 left-2 bg-primary text-primary-foreground" />
 * ```
 */
export default function ReadyBadge({ item, className }: { item: LibraryItem; className?: string }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { next, waiting } = item;
	if (!next || next.fileId === null || waiting === 0) return null;

	return (
		<span data-unwatched={waiting} className={cn("rounded-full px-2.5 py-1 text-[11.5px] leading-none font-bold tabular-nums shadow-sm", className)}>
			{t("library.ready", { unit: unitName(next, t) })}
		</span>
	);
}
