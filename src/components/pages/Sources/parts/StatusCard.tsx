import { sourceTone, type SearchAsks, type SourceEntry, type SourceTone, type SourcesSummary } from "../utils/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SearchAsksChoice from "./SearchAsksChoice.tsx";
import HealthDot from "./HealthDot.tsx";

import type { ReactNode } from "react";

type StatusCardProps = {
	searchAsks: SearchAsks;
	summary: SourcesSummary;
	sources: ReadonlyArray<SourceEntry>;
	checking: boolean;
	onCheckAll: () => void;
	onSearchAsksChange: (next: SearchAsks) => void;
	onOpenSource: (id: string) => void;
};

const TONE_LABEL: Record<SourceTone, string> = { ok: "answering", slow: "slow", failing: "not answering", off: "resting" };

/**
 * The live card inside the hero: how many sources answer, one bead per source, how Search asks them, and Check all.
 *
 * Trap: Check all probes enabled sources only (empty `ids` on `sources_check`). Beads open the source sheet.
 *
 * @example
 * ```tsx
 * <StatusCard sources={sources} summary={summary} checking={false} searchAsks={searchAsks} onCheckAll={check} onSearchAsksChange={setSearchAsks} onOpenSource={open} />
 * ```
 */
export default function StatusCard(props: StatusCardProps): ReactNode {
	// Props
	const { sources, summary, searchAsks, checking, onCheckAll, onSearchAsksChange, onOpenSource } = props;

	// Hooks
	const t = useT();

	// Constants
	const canCheck = sources.some((source) => source.enabled);

	return (
		<div className="min-w-0 rounded-[22px] border border-border/70 bg-card/85 p-5 backdrop-blur">
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">{t("sources.status.answering")}</span>
				<span className="font-heading text-[30px] leading-none font-bold tabular-nums">
					{summary.answering}
					<span className="ms-0.5 text-[16px] font-medium text-muted-foreground">/{summary.on}</span>
				</span>
			</div>
			<ul aria-label={t("sources.status.beads")} className="mt-4 flex flex-wrap items-center gap-2 max-md:hidden">
				{sources.length === 0 && <li className="text-[13px] text-muted-foreground">{t("sources.status.empty")}</li>}
				{sources.map((source) => (
					<li key={source.id}>
						<button
							type="button"
							onClick={(): void => onOpenSource(source.id)}
							className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] ring-1 ring-border hover:bg-foreground/5"
						>
							<HealthDot tone={sourceTone(source)} />
							{source.name}
							<span className="sr-only">{TONE_LABEL[sourceTone(source)]}</span>
						</button>
					</li>
				))}
			</ul>
			<div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4 max-md:mt-3 max-md:pt-3">
				<div className="min-w-0">
					<div className="mb-1 text-[11.5px] text-muted-foreground">{t("sources.status.searchAsks")}</div>
					<SearchAsksChoice value={searchAsks} onChange={onSearchAsksChange} />
				</div>
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={checking || !canCheck}
					className="h-9 rounded-full bg-transparent px-4 text-[12.5px]"
					onClick={onCheckAll}
				>
					{checking ? t("sources.status.checking") : t("sources.status.checkAll")}
				</Button>
			</div>
		</div>
	);
}
