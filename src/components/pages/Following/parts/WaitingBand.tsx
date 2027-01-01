import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { QuestionIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { whyText } from "../utils/words.ts";

import type { RuleDecision, RuleRow } from "@/api/Rules/index.ts";

type WaitingBandProps = {
	waiting: ReadonlyArray<RuleDecision>;
	rows: ReadonlyArray<RuleRow>;
	/** The question that is being answered. */
	answering: number | null;
	onAnswer: (decision: RuleDecision, name: string, take: boolean) => void;
};

/** The rest are behind a button. */
const FEW = 4;

/**
 * *Waiting for you*: what a rule found and did not take by itself, each with its reason and a yes or a no. Nothing at all when nothing waits.
 *
 * @example
 * ```tsx
 * <WaitingBand waiting={overview.waiting} rows={rows} answering={null} onAnswer={answer} />
 * ```
 */
export default function WaitingBand({ waiting, rows, answering, onAnswer }: WaitingBandProps): ReactNode {
	// State
	const [all, setAll] = useState<boolean>(false);

	// Hooks
	const words = useIntl();
	const { t } = words;

	return (
		<section aria-labelledby="following-waiting" data-waiting className="@container rounded-[24px] border border-amber-500/35 bg-amber-500/6 p-5 max-md:p-4">
			<SectionTitle id="following-waiting" icon={QuestionIcon} mark="確認">
				{t("following.waiting")}
			</SectionTitle>
			<ul className="m-0 mt-3 grid list-none gap-2.5 p-0 @4xl:grid-cols-2">
				{(all ? waiting : waiting.slice(0, FEW)).map((one) => {
					const { id, seriesId, unit, group, title } = one;
					const series = rows.find(({ rule }) => rule.seriesId === seriesId)?.series;
					const name = series?.title ?? title;
					return (
						<li key={id} className="flex min-w-0 items-center gap-3 rounded-[18px] bg-card/85 p-3 ring-1 ring-border/60 @max-md:flex-wrap">
							{series && <ShelfPicture item={series} className="h-16 w-11.5 shrink-0 rounded-lg" />}
							<div className="min-w-0 flex-1 @max-md:min-w-[calc(100%-4rem)]">
								<p title={name} className="truncate text-[14.5px] font-semibold">
									{name}
								</p>
								<p title={title} className="truncate text-[13px] text-foreground/80">
									{[unit && t("series.unit", { kind: unit.kind, n: unit.number }), group].filter(Boolean).join(" · ")}
								</p>
								<p className="mt-0.5 text-[13px] leading-snug text-pretty text-muted-foreground">{whyText(one, words)}</p>
							</div>
							<div className="flex shrink-0 gap-1.5">
								<Button
									type="button"
									disabled={answering !== null}
									aria-label={t("following.waiting.get", { name })}
									onClick={(): void => onAnswer(one, name, true)}
									className="h-8 rounded-full px-4 text-[13px]"
								>
									{t(answering === id ? "rules.answer.busy" : "rules.answer.get")}
								</Button>
								<Button
									type="button"
									variant="ghost"
									disabled={answering !== null}
									aria-label={t("following.waiting.no", { name })}
									onClick={(): void => onAnswer(one, name, false)}
									className="h-8 rounded-full px-4 text-[13px]"
								>
									{t("rules.answer.no")}
								</Button>
							</div>
						</li>
					);
				})}
			</ul>
			{waiting.length > FEW && !all && (
				<Button type="button" variant="ghost" onClick={(): void => setAll(true)} className="mt-2.5 h-8 rounded-full px-4 text-[13px]">
					{t("following.waiting.all", { count: waiting.length })}
				</Button>
			)}
		</section>
	);
}
