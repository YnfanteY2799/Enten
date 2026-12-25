import { SparkleIcon } from "@phosphor-icons/react";

import { latencyText, sourceTone } from "../utils/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import HealthDot from "./HealthDot.tsx";

import type { OrderSuggestion as Suggestion, SuggestedSide } from "../utils/suggestOrder.ts";
import type { ReactNode } from "react";

type OrderSuggestionProps = {
	suggestion: Suggestion;
	onUse: () => void;
	onLater: () => void;
};

/** One source's figures, the way the sheet's status card counts them. */
function Side({ side }: { side: SuggestedSide }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<li className="flex min-w-0 flex-wrap items-center gap-x-2">
			<HealthDot tone={sourceTone(side.source)} />
			<span className="max-w-full truncate font-medium text-foreground">{side.source.name}</span>
			<span className="text-muted-foreground">
				{side.medianMs === null
					? t("sources.suggest.sideNoAnswer", { pct: side.answeredPct })
					: t("sources.suggest.side", { pct: side.answeredPct, time: latencyText(side.medianMs, t) })}
			</span>
		</li>
	);
}

/**
 * F84 *A faster order*: in *In order* Search, the order the health history says would find titles sooner, with the
 * clearest reason (the source that would be asked earlier beside the one it passes) and *Use this order*.
 *
 * @example
 * ```tsx
 * {suggestion && <OrderSuggestion suggestion={suggestion} onUse={use} onLater={later} />}
 * ```
 */
export default function OrderSuggestion({ suggestion, onUse, onLater }: OrderSuggestionProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { lead, behind, moved } = suggestion;

	return (
		<aside
			aria-labelledby="sources-suggest"
			data-test="order-suggestion"
			className="mx-1 mt-3 mb-2 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-primary/[0.05] px-4 py-3.5 ring-1 ring-primary/15"
		>
			<div className="flex min-w-0 flex-1 basis-80 gap-3">
				<SparkleIcon aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-primary" />
				<div className="min-w-0 flex-1">
					<p id="sources-suggest" className="m-0 text-[14.5px] text-foreground">
						<span className="font-semibold">{t("sources.suggest.title")}</span>{" "}
						{t("sources.suggest.ask", { lead: lead.source.name, behind: behind.source.name })}
						{moved > 2 && <span className="text-muted-foreground"> {t("sources.suggest.moves", { count: moved })}</span>}
					</p>
					<ul className="m-0 mt-1.5 flex list-none flex-col gap-0.5 p-0 text-[13px]">
						<Side side={lead} />
						<Side side={behind} />
					</ul>
				</div>
			</div>
			<div className="flex shrink-0 items-center gap-2">
				<Button type="button" size="sm" className="h-9 rounded-full px-4" onClick={onUse}>
					{t("sources.suggest.use")}
				</Button>
				<Button type="button" size="sm" variant="ghost" className="h-9 rounded-full px-3 text-foreground/75" onClick={onLater}>
					{t("sources.suggest.later")}
				</Button>
			</div>
		</aside>
	);
}
