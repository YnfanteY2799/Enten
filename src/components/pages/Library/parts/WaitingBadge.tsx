import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { waitingText } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * How many episodes or chapters are on this computer and not watched or read (F167). Nothing when there are none.
 *
 * @example
 * ```tsx
 * <WaitingBadge item={item} className="absolute top-2 left-2" />
 * ```
 */
export default function WaitingBadge({ item, className }: { item: LibraryItem; className?: string }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { waiting, mode } = item;
	if (waiting === 0) return null;
	const text = waitingText(waiting, mode, t);

	return (
		<span
			title={text}
			data-unwatched={waiting}
			className={cn(
				"grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1.5 text-[11.5px] font-bold text-primary-foreground tabular-nums shadow-sm",
				className,
			)}
		>
			<span aria-hidden>{waiting > 99 ? "99+" : waiting}</span>
			<span className="sr-only">{text}</span>
		</span>
	);
}
