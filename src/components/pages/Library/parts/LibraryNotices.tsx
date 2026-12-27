import { libraryUnsortedOptions } from "@/api/Library/index.ts";
import { PlugsIcon, StackIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type LibraryNoticesProps = {
	mode: Mode;
	/** The folder could not be reached. */
	offline: boolean;
	/** Opens *Unsorted*. `null`: the hero already says it. */
	onSort: (() => void) | null;
};

const LINE = "mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] border border-border/70 bg-card/70 py-2 pr-2 pl-5 text-[14px]";

/**
 * What the last scan has to say: files that need a series, and a folder that could not be reached. Nothing most of the time.
 *
 * @example
 * ```tsx
 * <LibraryNotices mode="anime" offline={false} onSort={openUnsorted} />
 * ```
 */
export default function LibraryNotices({ mode, offline, onSort }: LibraryNoticesProps): ReactNode {
	// Hooks
	const t = useT();
	const { data: unsorted } = useQuery({ ...libraryUnsortedOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const count = unsorted?.length ?? 0;

	return (
		<>
			{offline && (
				<p role="status" className={cn(LINE, "py-3.5")}>
					<PlugsIcon aria-hidden weight="duotone" className="size-5 text-amber-700 dark:text-amber-400" />
					{t("library.scan.offline", { mode })}
				</p>
			)}
			{onSort && count > 0 && (
				<div data-unsorted-line className={LINE}>
					<StackIcon aria-hidden weight="duotone" className="size-5 text-primary" />
					<p className="min-w-0 flex-1">{t("library.unsorted.line", { count })}</p>
					<button
						type="button"
						onClick={onSort}
						className={cn(FOCUS_RING, "h-9 rounded-full bg-foreground/8 px-4 text-[13.5px] font-medium transition-colors hover:bg-foreground/15")}
					>
						{t("library.unsorted.pick")}
					</button>
				</div>
			)}
		</>
	);
}
