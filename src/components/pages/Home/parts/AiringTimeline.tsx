import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { itemKey, itemPath, relative, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type AiringTimelineProps = { mode: Mode; items: ReadonlyArray<HomeBlockItem> };

/**
 * Today as a line down the hours: what is out already is filled in, what is still to come is a ring, and the next one is said in words.
 *
 * @example
 * ```tsx
 * <AiringTimeline mode="anime" items={items} />
 * ```
 */
export default function AiringTimeline({ mode, items }: AiringTimelineProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();

	// Constants
	const now = Date.now();
	const rows = items.flatMap((item) => (item.note?.kind === "airs" ? [{ item, at: item.note.at, unit: item.note.unit }] : []));
	const next = rows.findIndex((row) => row.at > now);

	return (
		<ol className="m-0 list-none p-0">
			{rows.map(({ item, at, unit }, index) => {
				const out = at <= now;
				return (
					<li key={itemKey(item)} className="grid grid-cols-[4.75rem_1rem_minmax(0,1fr)] items-stretch gap-x-3">
						<time
							dateTime={new Date(at).toISOString()}
							className={cn(
								"self-center text-right text-[14px] font-semibold whitespace-nowrap tabular-nums",
								out ? "text-muted-foreground" : "text-foreground",
							)}
						>
							{intl.formatTime(at, { hour: "2-digit", minute: "2-digit" })}
						</time>
						<span aria-hidden className="relative grid place-items-center">
							<span
								className={cn(
									"absolute inset-x-0 mx-auto w-px bg-border",
									index === 0 ? "top-1/2" : "top-0",
									index === rows.length - 1 ? "bottom-1/2" : "bottom-0",
								)}
							/>
							<span className={cn("relative size-2.5 rounded-full", out ? "bg-primary" : "bg-card ring-2 ring-primary ring-inset")} />
						</span>
						<Link
							to={itemPath(item)}
							className={cn(FOCUS_RING, "my-1 flex min-w-0 items-center gap-3.5 rounded-2xl px-2 py-1.5 transition-colors hover:bg-foreground/[0.035]")}
						>
							<Cover item={item} className="size-11 shrink-0 rounded-[12px] ring-1 ring-foreground/10" />
							<span className="min-w-0 flex-1">
								<span className="block truncate text-[14.5px] font-semibold text-foreground">{item.title}</span>
								{unit !== null && <span className="block text-[12.5px] text-muted-foreground tabular-nums">{unitTag(unit, mode)}</span>}
							</span>
							{out ? (
								<span className="shrink-0 text-[12.5px] text-muted-foreground">{t("home.airing.out")}</span>
							) : (
								index === next && (
									<span className="shrink-0 rounded-full bg-primary/12 px-2.5 py-1 text-[12px] font-semibold text-primary">{relative(at, intl, now)}</span>
								)
							)}
						</Link>
					</li>
				);
			})}
		</ol>
	);
}
