import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type FreshEmptyProps = {
	mode: Mode;
	/** The sources failed: it can be asked again. */
	failed: boolean;
	busy: boolean;
	onRetry: () => void;
};

/**
 * *Fresh from your sources* with nothing in it (F117): a face, why, and *Try again* when the sources failed.
 *
 * @example
 * ```tsx
 * <FreshEmpty mode="anime" failed={isError} busy={isFetching} onRetry={retry} />
 * ```
 */
export default function FreshEmpty({ mode, failed, busy, onRetry }: FreshEmptyProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const kind = failed ? "failed" : "empty";

	return (
		<div className="rounded-[24px] border border-border/60 bg-card/70 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55">
			<KaomojiEmpty
				key={`${mode}-${kind}`}
				kind={`search-fresh-${kind}`}
				faces={failed ? SEARCH_FACES.failed : SEARCH_FACES.fresh}
				line={t(`search.fresh.${kind}`)}
				hint={t(`search.fresh.${kind}Hint`)}
				className="py-10"
				action={
					failed && (
						<button
							type="button"
							disabled={busy}
							onClick={onRetry}
							className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
						>
							<RefreshIcon busy={busy} />
							{t("search.fresh.retry")}
						</button>
					)
				}
			/>
		</div>
	);
}
