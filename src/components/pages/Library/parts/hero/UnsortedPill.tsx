import { libraryUnsortedOptions } from "@/api/Library/index.ts";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * How many files need a series, as the way to *Unsorted*. Nothing when there are none.
 *
 * @example
 * ```tsx
 * <UnsortedPill mode="anime" onSort={openUnsorted} />
 * ```
 */
export default function UnsortedPill({ mode, onSort }: { mode: Mode; onSort: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const { data } = useQuery({ ...libraryUnsortedOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const count = data?.length ?? 0;
	if (count === 0) return null;

	return (
		<button
			type="button"
			data-unsorted-line
			onClick={onSort}
			className={cn(
				FOCUS_RING,
				"inline-flex h-8 items-center gap-2 rounded-full border border-border/70 bg-card/85 px-3.5 text-[13px] font-medium transition-colors hover:border-foreground/30",
			)}
		>
			<span aria-hidden className="size-1.5 rounded-full bg-primary" />
			{t("library.unsorted.line", { count })}
			<ArrowRightIcon aria-hidden weight="bold" className="size-3.5 text-muted-foreground" />
		</button>
	);
}
