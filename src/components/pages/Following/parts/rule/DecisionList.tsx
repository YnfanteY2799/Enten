import { ArrowsClockwiseIcon, CheckIcon, HourglassMediumIcon, MinusIcon, QuestionIcon, WarningIcon, type Icon } from "@phosphor-icons/react";
import { momentText, whyText } from "../../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn, withKeys } from "@/utils/functions/helpers.ts";

import type { RuleDecision } from "@/api/Rules/index.ts";
import type { ReactNode } from "react";

const LOOKS: Record<RuleDecision["decision"], { icon: Icon; tone: string }> = {
	grab: { icon: CheckIcon, tone: "text-primary" },
	upgrade: { icon: ArrowsClockwiseIcon, tone: "text-primary" },
	wait: { icon: HourglassMediumIcon, tone: "text-foreground/70" },
	ask: { icon: QuestionIcon, tone: "text-amber-700 dark:text-amber-400" },
	hold: { icon: WarningIcon, tone: "text-amber-700 dark:text-amber-400" },
	seen: { icon: MinusIcon, tone: "text-foreground/45" },
	skip: { icon: MinusIcon, tone: "text-foreground/45" },
};

type DecisionListProps = {
	decisions: ReadonlyArray<RuleDecision>;
	label: string;
	/** What stands at the end of a row: when it came out, or when it was decided. */
	when: "published" | "decided";
};

/** A dry run has no IDs: there it is the release, and the episode or chapter it was looked at for. */
function contentOf({ id, sourceId, title, unit }: RuleDecision): string {
	return id === null ? JSON.stringify([sourceId, title, unit?.kind, unit?.number]) : String(id);
}

/**
 * What a rule did, or would have done, with each release, and why.
 *
 * @example
 * ```tsx
 * <DecisionList label="Why not?" when="decided" decisions={log} />
 * ```
 */
export default function DecisionList({ decisions, label, when }: DecisionListProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;

	return (
		<ul aria-label={label} className="m-0 list-none divide-y divide-border/50 p-0">
			{withKeys(decisions, contentOf).map(({ item: one, key }) => {
				const { decision, unit, title, group, publishedAt, at } = one;
				const { icon: Glyph, tone } = LOOKS[decision];
				const time = when === "published" ? publishedAt : at;
				return (
					<li key={key} data-decision={decision} className="flex items-start gap-3 py-2.5 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]">
						<Glyph aria-hidden weight="bold" className={cn("mt-0.5 size-4 shrink-0", tone)} />
						<div className="min-w-0 flex-1">
							<p className="text-[14px] leading-snug text-pretty">
								<span className="font-semibold">{t(`rules.did.${decision}`)}</span>
								{unit && <span className="tabular-nums"> · {t("series.unit", { kind: unit.kind, n: unit.number })}</span>}
								{group && <span> · {group}</span>}
							</p>
							<p className="text-[13px] leading-snug text-pretty text-foreground/80">{whyText(one, words)}</p>
							<p title={title} className="truncate text-[12.5px] text-muted-foreground">
								{title}
							</p>
						</div>
						{time !== null && <span className="shrink-0 pt-px text-[12.5px] text-muted-foreground tabular-nums">{momentText(time, intl)}</span>}
					</li>
				);
			})}
		</ul>
	);
}
