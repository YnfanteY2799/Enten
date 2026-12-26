import { CaretRightIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";

import { checkedWhen, failWords, sourceSparkBars, sourceTone, type SourceTone } from "../utils/index.ts";
import useCopied from "@/components/pages/Search/utils/useCopied.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import HealthDot from "./HealthDot.tsx";
import SourceSpark from "./SourceSpark.tsx";

import type { MessageValues } from "@/utils/i18n/types.ts";
import type { SourceHealthState, Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type Translate = (id: string, values?: MessageValues) => string;

type SourceSheetStatusProps = {
	source: Source;
	busy: boolean;
	health: SourceHealthSnapshot | null;
	onCheck: () => void;
};

/** Whether the sentence is about a check that got no answer (and so *Details* has something to show). */
function failed(source: Source, tone: SourceTone, health: SourceHealthSnapshot | null): boolean {
	if (!source.enabled || tone === "off" || !health || (health.checkCount ?? 0) === 0) return false;
	return tone === "failing" || health.lastOk === false;
}

function statusSentence(source: Source, tone: SourceTone, health: SourceHealthSnapshot | null, t: Translate): string {
	if (source.ineligible) return t(`sources.row.status.${source.ineligible}`);
	if (!source.enabled || tone === "off") return t("sources.sheet.health.off");
	if (!health || (health.checkCount ?? 0) === 0) return t(HEALTH_FALLBACK[tone]);
	const pct = health.answeredPct ?? 0;
	if (failed(source, tone, health)) {
		const why = failWords(health.lastReason, health.lastError, t);
		return why ? t("sources.sheet.status.failingDetail", { error: why }) : t("sources.sheet.health.failing");
	}
	const ms = health.lastLatencyMs ?? health.medianMs ?? 0;
	if (tone === "slow") return t("sources.sheet.status.slow", { ms, pct });
	return t("sources.sheet.status.ok", { ms, pct });
}

const HEALTH_FALLBACK: Record<SourceHealthState, string> = {
	ok: "sources.sheet.health.ok",
	slow: "sources.sheet.health.slow",
	failing: "sources.sheet.health.failing",
};

/**
 * The raw text of the last failure, folded under *Details* (F83): the sentence above says it in plain words, this is
 * what to paste into a bug report or show the source's author.
 */
function FailDetails({ raw }: { raw: string }): ReactNode {
	// Hooks
	const t = useT();
	const [copied, copy] = useCopied();

	return (
		<details className="group mt-2 ps-[18px]" data-test="source-fail-details">
			<summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-full text-[12px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
				<CaretRightIcon aria-hidden weight="bold" className="size-3 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
				{t("sources.sheet.details")}
			</summary>
			<div className="mt-2 rounded-xl border border-border/50 bg-background/70 px-3.5 py-3">
				<div className="flex items-start justify-between gap-3">
					<p className="text-[12px] text-muted-foreground">{t("sources.sheet.detailsHint")}</p>
					<button
						type="button"
						onClick={(): void => void copy(raw)}
						className="-my-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
					>
						{copied ? <CheckIcon aria-hidden className="size-3.5" /> : <CopyIcon aria-hidden className="size-3.5" />}
						<span aria-live="polite">{copied ? t("sources.sheet.detailsCopied") : t("sources.sheet.detailsCopy")}</span>
					</button>
				</div>
				<p className="mt-1.5 font-mono text-[11.5px] leading-relaxed break-words text-foreground/85 select-text">{raw}</p>
			</div>
		</details>
	);
}

/**
 * F86 status card: sentence (a failure in plain words, its raw text under *Details*), spark, answered/median line,
 * Check now + quiet hint.
 */
export default function SourceSheetStatus({ source, busy, health, onCheck }: SourceSheetStatusProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const tone = sourceTone(source);
	const spark = sourceSparkBars(source.id, health?.history);
	const sentence = statusSentence(source, tone, health, t);
	// Without a kind the sentence already carries the raw text, so there is nothing more to unfold.
	const raw = health?.lastReason && failed(source, tone, health) ? health.lastError?.trim() || null : null;
	const pct = health?.answeredPct ?? 0;
	const median = health?.medianMs;
	const hasChecks = (health?.checkCount ?? 0) > 0;

	return (
		<section className="rounded-[18px] border border-border/50 bg-foreground/[0.035] px-5 py-5">
			<p className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-foreground">
				<span className="mt-1.5">
					<HealthDot tone={tone} />
				</span>
				<span>{sentence}</span>
			</p>
			{raw && <FailDetails key={raw} raw={raw} />}

			<div className="mt-5 w-full">
				<SourceSpark bars={spark} tone={tone} checking={busy} alwaysShow />
			</div>

			<div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
				<span>
					{hasChecks
						? median !== null && median !== undefined
							? t("sources.sheet.status.meta", { pct, ms: median })
							: t("sources.sheet.status.metaNoMedian", { pct })
						: t("sources.sheet.status.metaEmpty")}
				</span>
				<span>{t("sources.sheet.status.checked", { when: checkedWhen(health?.checkedAt, t) })}</span>
			</div>

			<div className="mt-5 flex flex-wrap items-center gap-3">
				<Button type="button" variant="secondary" size="sm" disabled={busy} className="h-8 rounded-full px-3.5 shadow-none" onClick={onCheck}>
					{busy ? t("sources.row.checking") : t("sources.sheet.check")}
				</Button>
				<span className="text-[12.5px] text-muted-foreground">{t("sources.sheet.checkHint")}</span>
			</div>
		</section>
	);
}
