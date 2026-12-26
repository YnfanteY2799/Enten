import { cn, formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import WidgetCard, { WidgetNothing } from "./WidgetCard.tsx";
import { libraryListOptions } from "@/api/Library/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { EMPTY_ACTION } from "../utils/looks.ts";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

const NAMED = 3;

/** You are done with it, and it still takes room. One you are watching again is not done. */
function isDone({ status, bytes, waiting }: LibraryItem): boolean {
	return status === "completed" && waiting === 0 && bytes > 0;
}

/**
 * How much room the series you finished still take, the largest by name. It only tells: taking files away is done in the Library, where they
 * go to the recycle bin.
 *
 * @example
 * ```tsx
 * <WidgetCleanup block={block} />
 * ```
 */
export default function WidgetCleanup({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { mode } = block;

	// Hooks
	const t = useT();
	const { data } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const done = (data ?? []).filter(isDone).sort((a, b) => b.bytes - a.bytes);
	const [largest] = done;
	const room = done.reduce((sum, one) => sum + one.bytes, 0);

	if (!largest) return <WidgetCard block={block}>{data && <WidgetNothing>{t("home.widget.cleanup.none", { mode })}</WidgetNothing>}</WidgetCard>;

	return (
		<WidgetCard block={block} className="justify-between gap-4">
			<div>
				<p className="font-heading text-[clamp(1.9rem,12cqw,2.75rem)] leading-none font-bold tabular-nums">{formatSizeBytes(room)}</p>
				<p className="mt-1.5 text-[13px] text-pretty text-foreground/75">{t("home.widget.cleanup.in", { mode, count: done.length })}</p>
			</div>
			<ul className="m-0 flex list-none flex-col gap-2 p-0">
				{done.slice(0, NAMED).map(({ seriesId, title, bytes, coverColor }) => (
					<li key={seriesId} className="text-[12.5px]">
						<span className="flex items-baseline justify-between gap-3">
							<span title={title} className="min-w-0 truncate font-medium text-foreground">
								{title}
							</span>
							<span className="shrink-0 text-muted-foreground tabular-nums">{formatSizeBytes(bytes)}</span>
						</span>
						<span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-foreground/10">
							<span
								className="block h-full origin-left rounded-full bg-primary"
								style={{ transform: `scaleX(${bytes / largest.bytes})`, backgroundColor: coverColor ?? undefined }}
							/>
						</span>
					</li>
				))}
			</ul>
			<Link to="/Library?tab=completed" className={cn(EMPTY_ACTION, "self-start")}>
				{t("home.widget.cleanup.open")}
			</Link>
		</WidgetCard>
	);
}
