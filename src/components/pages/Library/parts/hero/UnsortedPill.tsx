import { libraryUnsortedOptions } from "@/api/Library/index.ts";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { NOTE_PILL } from "./classes.ts";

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
		<button type="button" data-unsorted-line onClick={onSort} className={NOTE_PILL}>
			<span aria-hidden className="size-1.5 rounded-full bg-primary" />
			{t("library.unsorted.line", { count })}
			<ArrowRightIcon aria-hidden weight="bold" className="size-3.5 text-muted-foreground" />
		</button>
	);
}
