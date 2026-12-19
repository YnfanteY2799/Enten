import { sourceSparkBars, sourceTone, type SourceHealthState, type SourceTone } from "../utils/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import HealthDot from "./HealthDot.tsx";
import SourceSpark from "./SourceSpark.tsx";

import type { MessageValues } from "@/utils/i18n/types.ts";
import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type Translate = (id: string, values?: MessageValues) => string;

type SourceSheetStatusProps = {
	source: Source;
	busy: boolean;
	health: SourceHealthSnapshot | null;
	onCheck: () => void;
};

function statusSentence(source: Source, tone: SourceTone, health: SourceHealthSnapshot | null, t: Translate): string {
	if (!source.enabled || tone === "off") return t("sources.sheet.health.off");
	if (!health || (health.checkCount ?? 0) === 0) return t(HEALTH_FALLBACK[tone]);
	const pct = health.answeredPct ?? 0;
	if (tone === "failing" || health.lastOk === false) {
		return health.lastError?.trim()
			? t("sources.sheet.status.failingDetail", { error: health.lastError })
			: t("sources.sheet.health.failing");
	}
	const ms = health.lastLatencyMs ?? health.medianMs ?? 0;
	if (tone === "slow") return t("sources.sheet.status.slow", { ms, pct });
	return t("sources.sheet.status.ok", { ms, pct });
}

function checkedWhen(checkedAt: number | undefined, t: Translate): string {
	if (!checkedAt || checkedAt <= 0) return t("sources.hero.check.never");
	const ageSec = Math.max(0, Math.floor(Date.now() / 1000) - checkedAt);
	if (ageSec < 90) return t("sources.hero.check.justNow");
	if (ageSec < 3600) return t("sources.sheet.status.checkedMins", { n: Math.max(1, Math.round(ageSec / 60)) });
	if (ageSec < 86400) return t("sources.sheet.status.checkedHours", { n: Math.max(1, Math.round(ageSec / 3600)) });
	return t("sources.sheet.status.checkedDays", { n: Math.max(1, Math.round(ageSec / 86400)) });
}

const HEALTH_FALLBACK: Record<SourceHealthState, string> = {
	ok: "sources.sheet.health.ok",
	slow: "sources.sheet.health.slow",
	failing: "sources.sheet.health.failing",
};

/**
 * F86 status card: sentence, spark, answered/median line, Check now + quiet hint.
 */
export default function SourceSheetStatus({ source, busy, health, onCheck }: SourceSheetStatusProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const tone = sourceTone(source);
	const spark = sourceSparkBars(source.id, health?.history);
	const sentence = statusSentence(source, tone, health, t);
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
