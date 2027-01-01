import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import SeriesLink from "@/components/pages/Calendar/parts/SeriesLink.tsx";
import { CHIP } from "@/components/pages/Series/parts/PlanButton.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import DismissButton from "./DismissButton.tsx";
import { reasonText } from "../utils/words.ts";
import ShelfTitle from "./ShelfTitle.tsx";

import type { PickActions } from "../utils/types.ts";
import type { Pick } from "@/api/ForYou/index.ts";
import type { ReactNode } from "react";

/**
 * *Worth a rewatch*: what the user finished and liked, or what goes on soon.
 *
 * @example
 * ```tsx
 * <AgainGrid picks={page.again} actions={actions} />
 * ```
 */
export default function AgainGrid({ picks, actions }: { picks: ReadonlyArray<Pick>; actions: PickActions }): ReactNode {
	const { mode, open, opening, dismiss } = actions;

	// Hooks
	const words = useIntl();
	const { t } = words;

	return (
		<section aria-labelledby="foryou-again">
			<ShelfTitle id="foryou-again" mark="再">
				{t("foryou.again", { mode })}
			</ShelfTitle>
			<ul aria-labelledby="foryou-again" className="m-0 mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3 p-0">
				{picks.map((pick) => {
					const { series, reason } = pick;
					return (
						<li key={seriesKey(series)} className="group/tile relative">
							<SeriesLink series={series} onOpen={open} opening={opening} className="relative h-36 w-full overflow-hidden rounded-[20px]">
								<ShelfPicture wide item={series} className="absolute inset-0 size-full" />
								{/* On a picture, so it does not follow the theme. */}
								<span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/55 to-transparent px-3.5 pt-12 pb-3 text-white">
									<span className="block truncate font-heading text-[16px] font-bold">{series.title}</span>
									<span data-reason={reason.kind} className="block truncate text-[13px] text-white/90">
										{reasonText(reason, "card", mode, words)}
									</span>
								</span>
							</SeriesLink>
							<DismissButton
								title={series.title}
								onDismiss={(): void => dismiss(pick)}
								className={cn(
									CHIP,
									"top-2 right-2 size-8 group-hover/tile:translate-y-0 group-hover/tile:opacity-100 hover:bg-white hover:text-black focus-visible:opacity-100 pointer-fine:opacity-0",
								)}
							/>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
