import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import HeroAttention, { type Attention } from "./HeroAttention.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import HeroStandouts from "./HeroStandouts.tsx";
import HeroTitle from "./HeroTitle.tsx";

import type { Standout } from "../utils/standouts.ts";
import type { SourcesSummary } from "../utils/index.ts";
import type { ReactNode, Ref } from "react";

type HeroLeadProps = {
	ref?: Ref<HTMLDivElement>;
	summary: SourcesSummary;
	/** Some source was checked, now or before. */
	checked: boolean;
	attention: Attention | null;
	/** Shown under the rest, level with the foot of the board. */
	standouts: ReadonlyArray<Standout>;
	/** *Check all*, while it is the next thing to do. */
	action?: ReactNode;
	busyIds: ReadonlyArray<string>;
	onOpenSource: (id: string) => void;
	onCheckSource: (id: string) => void;
	onCheckSources: (ids: ReadonlyArray<string>) => void;
	onRestSources: (ids: ReadonlyArray<string>, untilItAnswers?: boolean) => void;
};

/**
 * The hero's left side: the sentence, what it is about, and under it what fills the height of the board beside it.
 *
 * @example
 * ```tsx
 * <HeroLead ref={anchorRef} summary={summary} checked attention={null} standouts={standouts} busyIds={[]} onOpenSource={open}
 *   onCheckSource={check} onCheckSources={checkMany} onRestSources={rest} />
 * ```
 */
export default function HeroLead(props: HeroLeadProps): ReactNode {
	const { ref, summary, checked, attention, standouts, action, busyIds, onOpenSource, onCheckSource, onCheckSources, onRestSources } = props;

	// Hooks
	const t = useT();

	return (
		<div ref={ref} className="flex min-w-0 flex-col self-stretch">
			<InkHeroCopy titleAs="h2" descriptionOnMobile={false} title={<HeroTitle summary={summary} checked={checked} />}>
				{attention === null ? t("sources.hero.shipNone") : undefined}
			</InkHeroCopy>
			{attention !== null && (
				<HeroAttention
					attention={attention}
					busyIds={busyIds}
					onOpenSource={onOpenSource}
					onCheckSource={onCheckSource}
					onCheckSources={onCheckSources}
					onRestSources={onRestSources}
				/>
			)}
			{action !== undefined && <div className="mt-6">{action}</div>}
			{standouts.length > 0 && (
				<div className="mt-auto pt-5">
					<HeroStandouts look="panel" standouts={standouts} onOpenSource={onOpenSource} />
				</div>
			)}
		</div>
	);
}
