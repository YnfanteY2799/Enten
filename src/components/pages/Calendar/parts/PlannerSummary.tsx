import Button from "@/components/ui/animated/form/button/index.tsx";
import { BookmarkSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { hoursOf } from "../utils/planner.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";

import type { SeasonChoice } from "@/api/Rules/index.ts";
import type { Planner } from "../utils/usePlanner.ts";
import type { ReactNode } from "react";

const COUNTED: ReadonlyArray<SeasonChoice> = ["keep", "maybe", "skip"];

/**
 * How many of each there are, how long what is kept takes, and the button that sends it to the plan.
 *
 * @example
 * ```tsx
 * <PlannerSummary planner={planner} season="Winter 2027" />
 * ```
 */
export default function PlannerSummary({ planner, season }: { planner: Planner; season: string }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { counts, waiting, sending, picks, series } = planner;
	const kept = (series ?? []).filter((one) => picks.get(seriesKey(one)) === "keep");

	return (
		<aside
			aria-labelledby="planner-yours"
			className="self-start rounded-3xl border border-border/60 bg-card/70 p-5 @4xl:sticky @4xl:top-6 @4xl:col-start-2 @4xl:row-start-1"
		>
			<h2 id="planner-yours" className="font-heading text-[21px] font-bold">
				{t("planner.yours", { season })}
			</h2>
			<dl className="m-0 mt-4 grid grid-cols-3 gap-2">
				{COUNTED.map((one) => (
					<div key={one} className="flex flex-col-reverse items-center rounded-2xl bg-foreground/5 py-3">
						<dt className="text-[12.5px] text-muted-foreground">{t(`planner.pick.${one}`)}</dt>
						<dd className="m-0 font-heading text-[24px] leading-tight font-bold tabular-nums">{counts[one]}</dd>
					</div>
				))}
			</dl>
			{kept.length > 0 && <p className="mt-3.5 text-[13px] text-muted-foreground tabular-nums">{t("planner.hours", { hours: hoursOf(kept) })}</p>}
			<Button
				type="button"
				onClick={planner.send}
				disabled={waiting.length === 0 || sending}
				aria-busy={sending}
				className="mt-4 h-11 w-full rounded-full text-[14px]"
			>
				<BookmarkSimpleIcon aria-hidden weight="bold" className="size-4" />
				{t("planner.send", { count: waiting.length })}
			</Button>
			<p className="mt-3 text-[13px] leading-snug text-pretty text-muted-foreground">
				{t(kept.length > 0 && waiting.length === 0 ? "planner.send.done" : "planner.send.hint")}
			</p>
		</aside>
	);
}
