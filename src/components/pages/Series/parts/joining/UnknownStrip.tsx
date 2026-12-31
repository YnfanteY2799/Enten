import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { TRACKER_NAMES } from "@/utils/consts/trackers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { QuestionIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import EntryDialog from "./EntryDialog.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";

/**
 * The main tracker does not have this series, or nobody can say for certain which one it is: whose facts are here then, and *Pick it*.
 *
 * @example
 * ```tsx
 * <UnknownStrip page={page} />
 * ```
 */
export default function UnknownStrip({ page: { detail } }: { page: SeriesPageModel }): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();

	if (detail.freshness !== "unknown") return null;

	// Constants
	const { factsFrom } = detail;

	return (
		<div data-series-unknown className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] bg-primary/8 px-4 py-2.5">
			<QuestionIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
			<p className="min-w-0 flex-1 basis-60 text-[14px]">
				{factsFrom ? t("series.unknown.with", { from: TRACKER_NAMES[factsFrom] }) : t("series.unknown.bare")}
			</p>
			<button
				type="button"
				onClick={(): void => setOpen(true)}
				className={cn(
					FOCUS_RING,
					"inline-flex h-8 shrink-0 items-center rounded-full bg-foreground/8 px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/14",
				)}
			>
				{t("series.id.pick")}
			</button>
			<EntryDialog detail={detail} open={open} onClose={(): void => setOpen(false)} />
		</div>
	);
}
