import { useClock, type SourceAnswersView } from "../utils/useSourceAnswers.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { secondsValue } from "../utils/answerLine.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";

import type { ReactNode } from "react";

type AnswerStatsProps = { view: SourceAnswersView };

/**
 * The two numbers beside the field, like the Downloads hero's Current and Peak: how long the sources take (the usual wait, a running clock
 * while they are asked, then the time of the last answer) and how many answer.
 *
 * Trap: the clock re-renders ten times a second while sources are out, so it lives here and not in the hero.
 *
 * @example
 * ```tsx
 * <AnswerStats view={view} />
 * ```
 */
export default function AnswerStats({ view }: AnswerStatsProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const now = useClock(view.searching);

	// Constants
	const figure = view.figure(now);

	return (
		<dl className="m-0 grid grid-cols-[auto_auto] content-start gap-x-8 gap-y-3">
			<Stat label={figure.label}>
				<span className="font-heading text-[30px] leading-none font-bold tabular-nums">
					{figure.ms === null ? "—" : intl.formatNumber(secondsValue(figure.ms), { minimumFractionDigits: 1 })}
				</span>
				{figure.ms !== null && <span className="text-[12.5px] text-foreground/75">s</span>}
			</Stat>
			<Stat label={t(view.searched ? "search.stats.answered" : "search.stats.answeredLately")}>
				<span className="font-heading text-[22px] leading-none font-bold tabular-nums">
					{view.searched
						? t("search.stats.answeredOf", { answered: view.answeredCount, total: view.lanes.length })
						: view.answeredPct === null
							? "—"
							: intl.formatNumber(view.answeredPct / 100, { style: "percent" })}
				</span>
			</Stat>
		</dl>
	);
}

function Stat({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className={SMALL_TEXT_WASH}>
			<dt className="text-[13px] whitespace-nowrap text-foreground/75">{label}</dt>
			<dd className="m-0 mt-1 flex h-8 items-baseline gap-1">{children}</dd>
		</div>
	);
}
