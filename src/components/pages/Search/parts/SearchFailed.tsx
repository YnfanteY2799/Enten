import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * The search failed and nothing arrived: a face, what happened and *Try again*. The reason itself stays in the status line above.
 *
 * @example
 * ```tsx
 * <SearchFailed onRetry={(): void => runSearch(query, filters)} />
 * ```
 */
export default function SearchFailed({ onRetry }: { onRetry: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="rounded-[28px] border border-dashed border-border">
			<KaomojiEmpty
				kind="search-failed"
				faces={SEARCH_FACES.failed}
				line={t("search.failed.line")}
				hint={t("search.failed.hint")}
				action={
					<button
						type="button"
						onClick={onRetry}
						className={cn(
							FOCUS_RING,
							"inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5",
						)}
					>
						<ArrowClockwiseIcon weight="bold" className="size-3.5" />
						{t("search.failed.retry")}
					</button>
				}
			/>
		</div>
	);
}
