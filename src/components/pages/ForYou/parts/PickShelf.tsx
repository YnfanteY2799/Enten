import PlanButton, { CHIP } from "@/components/pages/Series/parts/PlanButton.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SeriesCover from "@/components/pages/Series/parts/SeriesCover.tsx";
import { BookmarkSimpleIcon, CheckIcon } from "@phosphor-icons/react";
import { TILES } from "@/components/pages/Series/parts/card.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import DismissButton from "./DismissButton.tsx";
import { reasonText } from "../utils/words.ts";

import type { PickActions } from "../utils/types.ts";
import type { Pick } from "@/api/ForYou/index.ts";
import type { ReactNode } from "react";

type PickShelfProps = {
	picks: ReadonlyArray<Pick>;
	actions: PickActions;
	/** The id of the heading. */
	labelledBy: string;
	/** The heading names the other series already. */
	beside?: boolean;
};

/**
 * A shelf of covers, each with the reason it is there, *Plan* and *Not interested*.
 *
 * @example
 * ```tsx
 * <PickShelf picks={shelf.picks} actions={actions} labelledBy="foryou-mood" />
 * ```
 */
export default function PickShelf({ picks, actions, labelledBy, beside = false }: PickShelfProps): ReactNode {
	const { mode, open, opening, plan, planning, dismiss } = actions;

	// Hooks
	const words = useIntl();
	const keys = useShelfKeys(picks.length);

	// Constants
	const { t } = words;

	return (
		<ul ref={keys.ref} aria-labelledby={labelledBy} onKeyDown={keys.onKeyDown} className={TILES}>
			{picks.map((pick, index) => {
				const { series, status, reason } = pick;
				const key = seriesKey(series);
				const planned = status === "planning";
				return (
					<li key={key} className="group/tile relative min-w-0">
						<button
							type="button"
							data-shelf-link
							aria-busy={opening === key}
							onClick={(): void => open(series)}
							onFocus={(): void => keys.onStop(index)}
							tabIndex={index === keys.stop ? 0 : -1}
							className={cn(FOCUS_RING, "group/rel block w-full cursor-pointer rounded-[16px] text-left aria-busy:opacity-60")}
						>
							<SeriesCover
								series={series}
								className="aspect-2/3 w-full rounded-[16px] shadow-none transition-[translate] duration-200 ease-out group-hover/tile:-translate-y-1 group-focus-visible/rel:-translate-y-1 motion-reduce:transition-none"
							/>
							<span title={series.title} className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold">
								{series.title}
							</span>
							<span
								data-reason={reason.kind}
								title={reason.kind === "liked" ? t("series.recommended.votes", { count: reason.votes }) : undefined}
								className="mt-0.5 line-clamp-3 text-[12.5px] leading-snug text-pretty text-muted-foreground"
							>
								{reasonText(reason, beside ? "beside" : "card", mode, words)}
							</span>
						</button>
						<DismissButton
							title={series.title}
							onDismiss={(): void => dismiss(pick)}
							className={cn(
								CHIP,
								"top-1.5 left-1.5 size-8 group-hover/tile:opacity-100 hover:bg-white hover:text-black focus-visible:opacity-100 pointer-fine:opacity-0",
							)}
						/>
						{planned || status === "completed" ? (
							<span className="pointer-events-none absolute inset-x-0 top-0 aspect-2/3">
								<span className={cn(CHIP, "bottom-2 left-2 h-6 px-2 text-[11.5px] font-semibold", planned && "bg-primary text-primary-foreground")}>
									{planned ? <BookmarkSimpleIcon aria-hidden weight="fill" className="size-3" /> : <CheckIcon aria-hidden weight="bold" className="size-3" />}
									{planned ? t("foryou.planned") : t("library.status.completed", { mode })}
								</span>
							</span>
						) : (
							<PlanButton title={series.title} busy={planning === key} onPlan={(): void => plan(pick)} />
						)}
					</li>
				);
			})}
		</ul>
	);
}
