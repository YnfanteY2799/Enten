import { checkedWhen, failWords, latencyText, sentenceStart, sourceTone } from "../utils/index.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HealthDot from "./HealthDot.tsx";

import type { FailReason, HealthCheck, Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

/** A source that needs a look, and what the stored checks say about it. */
export type TroubleItem = {
	source: Source;
	tone: "failing" | "slow";
	/** How many of the newest checks in a row got no answer. */
	missed: number;
	/** When that run of misses began, in Unix seconds; `null` when the backend sent no checks. */
	since: number | null;
	/** The raw text of the newest failure (shown on hover) and its kind (the plain words on the line). */
	error: string | null;
	reason: FailReason | null;
	medianMs: number | null;
};

/** What the hero's left column has to say beyond its sentence. */
export type Attention =
	| { kind: "unchecked" }
	| {
			kind: "trouble";
			items: Array<TroubleItem>;
			more: number;
			/** Every source that needs a look, shown or counted. */
			ids: Array<string>;
			/** The ones among them that do not answer at all: the only ones worth resting in one go. */
			failingIds: Array<string>;
	  };

/** Rows shown at most, so the left side stays about as tall as the board; the rest are counted, and the *Needs a look* chip in the list holds them all. */
const MAX_ITEMS = 2;

/** The run of misses at the newest end of the stored checks. */
function missedRun(checks: ReadonlyArray<HealthCheck>): { missed: number; since: number | null } {
	let missed = 0;
	for (let index = checks.length - 1; index >= 0 && checks[index]?.ok === false; index--) missed++;
	return { missed, since: missed > 0 ? (checks[checks.length - missed]?.at ?? null) : null };
}

/** The same from the bar heights alone, for a backend that sends no checks. */
function missedFromHistory(history: ReadonlyArray<number>, count: number): number {
	let missed = 0;
	for (let index = history.length - 1; index >= history.length - count && history[index] === 0; index--) missed++;
	return missed;
}

/**
 * Picks what the hero should point at: nothing checked yet, or the switched-on sources that fail or are slow, failing ones first.
 * `null` when all is well, and the hero says what Enten ships instead.
 *
 * @example
 * ```ts
 * const attention = attentionFor(sources, checks.healthById);
 * ```
 */
export function attentionFor(sources: ReadonlyArray<Source>, healthById: Readonly<Record<string, SourceHealthSnapshot>>): Attention | null {
	const enabled = sources.filter((source) => source.enabled);
	if (enabled.length === 0) return null;
	if (enabled.every((source) => (healthById[source.id]?.checkCount ?? 0) === 0)) return { kind: "unchecked" };
	const items = enabled
		.filter((source) => sourceTone(source) === "failing" || sourceTone(source) === "slow")
		.map((source): TroubleItem => {
			const health = healthById[source.id];
			const run = health?.checks ? missedRun(health.checks) : { missed: missedFromHistory(health?.history ?? [], health?.checkCount ?? 0), since: null };
			return {
				source,
				tone: source.health === "failing" ? "failing" : "slow",
				...run,
				error: health?.lastError?.trim() || null,
				reason: health?.lastReason ?? null,
				medianMs: health?.medianMs ?? null,
			};
		})
		.sort((a, b) => (a.tone === b.tone ? a.source.priority - b.source.priority : a.tone === "failing" ? -1 : 1));
	if (items.length === 0) return null;
	return {
		kind: "trouble",
		items: items.slice(0, MAX_ITEMS),
		more: Math.max(0, items.length - MAX_ITEMS),
		ids: items.map((item) => item.source.id),
		failingIds: items.filter((item) => item.tone === "failing").map((item) => item.source.id),
	};
}

type HeroAttentionProps = {
	attention: Attention;
	busyIds: ReadonlyArray<string>;
	onOpenSource: (id: string) => void;
	onCheckSource: (id: string) => void;
	/** Checks several at once, as one run with progress. */
	onCheckSources: (ids: ReadonlyArray<string>) => void;
	/** Switches them off (with an Undo), so Search stops waiting for them. `untilItAnswers`: until the schedule finds them answering again. */
	onRestSources: (ids: ReadonlyArray<string>, untilItAnswers?: boolean) => void;
};

/** Small actions on a row, the hero's quiet pill at a smaller size. */
const ROW_ACTION =
	"inline-flex min-h-8 items-center rounded-full bg-foreground/8 px-3.5 py-1 text-start text-[13.5px] font-medium transition-colors hover:bg-foreground/15 disabled:pointer-events-none disabled:opacity-50";

/**
 * Under the hero's sentence: which sources it is talking about, what their checks say in plain words, and the two things to do about it.
 * Check again asks the source once more; Rest it switches it off, so Search stops waiting for it, and one that stopped answering comes back by
 * itself when it answers again (while the schedule checks sources at all). With two or more, the foot does the same
 * for all of them at once.
 *
 * Why a solid surface: the text is small and sits over the sky, so it needs the card's colour right behind it to keep 4.5:1.
 *
 * @example
 * ```tsx
 * <HeroAttention attention={attention} busyIds={[]} onOpenSource={open} onCheckSource={check} onCheckSources={checkMany} onRestSources={rest} />
 * ```
 */
export default function HeroAttention({ attention, busyIds, onOpenSource, onCheckSource, onCheckSources, onRestSources }: HeroAttentionProps): ReactNode {
	// Hooks
	const t = useT();
	const { locale } = useIntl();
	const comesBack = useSettingsSlice("sources").value.checkEvery !== "never";

	// Constants
	const busySet = new Set(busyIds);

	// Functions
	function sentence(item: TroubleItem): string {
		if (item.tone === "slow")
			return item.medianMs === null ? t("sources.attention.slow") : t("sources.attention.slowMs", { time: latencyText(item.medianMs, t) });
		if (item.missed === 0) return t("sources.attention.failing");
		const missed = t("sources.attention.missed", { count: item.missed });
		return item.since === null ? missed : `${missed} · ${t("sources.attention.since", { when: checkedWhen(item.since, t) })}`;
	}

	if (attention.kind === "unchecked") {
		return <p className="mt-4 max-w-[46ch] text-[16px] leading-relaxed text-foreground/80">{t("sources.attention.unchecked")}</p>;
	}

	return (
		<div className="mt-5 max-w-[34rem] rounded-2xl bg-[color-mix(in_srgb,var(--ink-surface)_94%,transparent)] px-4 py-1 ring-1 ring-border/60">
			<ul className="divide-y divide-border/60">
				{attention.items.map((item) => {
					const busy = busySet.has(item.source.id);
					const untilItAnswers = comesBack && item.tone === "failing";
					return (
						<li key={item.source.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
							<div className="min-w-0 flex-1 basis-56">
								<p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[15px] leading-snug">
									<span className="self-center">
										<HealthDot tone={item.tone} />
									</span>
									<button
										type="button"
										onClick={(): void => onOpenSource(item.source.id)}
										className="font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline"
									>
										{item.source.name}
									</button>
									<span className={cn(item.tone === "failing" ? "text-red-700 dark:text-red-400" : "text-amber-800 dark:text-amber-400")}>
										{busy ? t("sources.lanes.reading.checking") : sentence(item)}
									</span>
								</p>
								{item.tone === "failing" && item.error !== null && (
									<p title={item.error} className="mt-1 truncate ps-4 text-[14px] text-foreground/75">
										{sentenceStart(failWords(item.reason, item.error, t) ?? item.error, locale)}
									</p>
								)}
							</div>
							<div className="flex max-w-full flex-wrap gap-2">
								<button type="button" disabled={busy} className={ROW_ACTION} onClick={(): void => onCheckSource(item.source.id)}>
									{t("sources.attention.checkAgain")}
								</button>
								<button
									type="button"
									disabled={busy}
									className={ROW_ACTION}
									title={t(untilItAnswers ? "sources.attention.restUntilHint" : "sources.attention.restHint")}
									onClick={(): void => onRestSources([item.source.id], untilItAnswers)}
								>
									{t(untilItAnswers ? "sources.attention.restUntil" : "sources.attention.rest")}
								</button>
							</div>
						</li>
					);
				})}
			</ul>
			{attention.ids.length > 1 && (
				<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 py-3">
					<p className="text-[14px] text-foreground/75">{attention.more > 0 ? t("sources.attention.more", { count: attention.more }) : ""}</p>
					<div className="flex flex-wrap gap-2">
						<button type="button" disabled={busyIds.length > 0} className={ROW_ACTION} onClick={(): void => onCheckSources(attention.ids)}>
							{t("sources.attention.checkThese", { count: attention.ids.length })}
						</button>
						{attention.failingIds.length > 1 && (
							<button type="button" disabled={busyIds.length > 0} className={ROW_ACTION} onClick={(): void => onRestSources(attention.failingIds, comesBack)}>
								{t("sources.attention.restThese", { count: attention.failingIds.length })}
							</button>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
