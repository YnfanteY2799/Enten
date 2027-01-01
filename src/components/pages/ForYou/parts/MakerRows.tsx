import { BookmarkSimpleIcon, PlusIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import SeriesLink from "@/components/pages/Calendar/parts/SeriesLink.tsx";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import DismissButton, { QUIET } from "./DismissButton.tsx";
import ShelfTitle from "./ShelfTitle.tsx";
import { Link } from "react-router";

import type { PickActions } from "../utils/types.ts";
import type { Maker } from "@/api/ForYou/index.ts";
import type { ReactNode } from "react";

/**
 * *The people behind it*: the studios or authors the user follows or keeps coming back to, and what is next from each.
 *
 * @example
 * ```tsx
 * <MakerRows makers={page.makers} actions={actions} />
 * ```
 */
export default function MakerRows({ makers, actions }: { makers: ReadonlyArray<Maker>; actions: PickActions }): ReactNode {
	const { mode, open, opening, plan, planning, dismiss } = actions;

	// Hooks
	const t = useT();

	return (
		<section aria-labelledby="foryou-makers">
			<ShelfTitle id="foryou-makers" mark="匠" aside={t("foryou.makers.about", { mode })}>
				{t("foryou.makers")}
			</ShelfTitle>
			<ul aria-labelledby="foryou-makers" className="m-0 mt-2 list-none divide-y divide-border/60 p-0">
				{makers.map(({ personId, name, seen, followed, next }) => {
					const { series, status } = next;
					const key = seriesKey(series);
					const busy = planning === key;
					return (
						<li key={name} className="flex items-center gap-3 py-3.5">
							<div className="min-w-0 flex-1">
								{personId === null ? (
									<p className="truncate font-heading text-[18px] font-bold">{name}</p>
								) : (
									<Link
										to={`/People/${String(personId)}`}
										className={cn(
											FOCUS_RING,
											"block w-fit max-w-full truncate rounded-sm font-heading text-[18px] font-bold underline-offset-4 hover:underline",
										)}
									>
										{name}
									</Link>
								)}
								<p data-reason="maker" className="text-[13.5px] text-muted-foreground">
									{t("foryou.maker", { count: seen, followed: String(followed) })}
								</p>
								<p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13.5px]">
									<span className="shrink-0 text-muted-foreground">{t("foryou.maker.next")}</span>
									<span className="truncate font-semibold">{series.title}</span>
								</p>
							</div>
							{status === "planning" ? (
								<span title={t("foryou.planned")} className="inline-flex size-8 shrink-0 items-center justify-center text-primary">
									<BookmarkSimpleIcon aria-hidden weight="fill" className="size-4" />
									<span className="sr-only">{t("foryou.planned")}</span>
								</span>
							) : (
								<button
									type="button"
									aria-disabled={busy}
									title={t("series.plan.hint")}
									onClick={(): void => plan(next)}
									aria-label={`${t("series.plan")}: ${series.title}`}
									className={cn(FOCUS_RING, "inline-flex shrink-0 items-center justify-center rounded-full", QUIET)}
								>
									{busy ? (
										<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
									) : (
										<PlusIcon aria-hidden weight="bold" className="size-4" />
									)}
								</button>
							)}
							<DismissButton title={series.title} onDismiss={(): void => dismiss(next)} className={QUIET} />
							<SeriesLink series={series} onOpen={open} opening={opening} className="shrink-0 rounded-[10px]">
								<ShelfPicture item={series} className="h-18 w-12.5 rounded-[10px] ring-1 ring-foreground/10" />
								<span className="sr-only">{series.title}</span>
							</SeriesLink>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
