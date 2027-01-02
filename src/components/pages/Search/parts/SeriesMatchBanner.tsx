import { seriesMatchForget, seriesMatchOptions, seriesMatchPick, type SeriesCard, type SeriesMatch } from "@/api/Search/index.ts";
import { refOf, seriesKey } from "@/utils/functions/seriesRef.ts";
import { m, useReducedMotion } from "motion/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import GlideHeight from "./GlideHeight.tsx";
import NamedSeries from "./NamedSeries.tsx";

import type { ReleaseSummary } from "../utils/index.ts";
import type { Mode } from "@/types/common.ts";

type SeriesMatchBannerProps = {
	mode: Mode;
	/** The query as it was searched: the key the pick is kept under. */
	query: string;
	match: SeriesMatch;
	releases: ReleaseSummary;
	/** What is in the library, by `seriesKey`. */
	owned: ReadonlySet<string>;
	/** Results are still arriving: the sentence waits for them. */
	settling: boolean;
	/** Open *Pick series* on arrival, as a `pick=1` link asks. */
	openPick?: boolean;
};

/** Covers come from AniList's CDN (allowed in the CSP's `img-src`). No referrer leaves with the request. */
function Cover({ series, className }: { series: SeriesCard; className?: string }): ReactNode {
	return series.cover ? (
		<img
			src={series.cover}
			alt=""
			loading="lazy"
			decoding="async"
			referrerPolicy="no-referrer"
			className={cn("object-cover", className)}
			style={{ backgroundColor: series.coverColor ?? undefined }}
		/>
	) : (
		<span aria-hidden className={cn("bg-primary/15", className)} style={{ backgroundColor: series.coverColor ?? undefined }} />
	);
}

/** The series' own art behind the words, in a slow drift. */
function BannerArt({ src }: { src: string }): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	return (
		<m.img
			src={src}
			alt=""
			aria-hidden
			referrerPolicy="no-referrer"
			decoding="async"
			className="absolute inset-0 -z-10 size-full scale-110 object-cover object-[70%_30%]"
			animate={reduced ? undefined : { x: ["-2%", "2%"], y: ["1%", "-1%"] }}
			transition={reduced ? undefined : { duration: 26, ease: "easeInOut", repeat: Infinity, repeatType: "mirror" }}
		/>
	);
}

type PickActionsProps = {
	match: SeriesMatch;
	picking: boolean;
	canPick: boolean;
	onToggle: () => void;
	/** Drops the pick kept for these words. */
	onForget: () => void;
};

/** *Pick series*, and *Forget* for a pick that was made. */
function PickActions({ match, picking, canPick, onToggle, onForget }: PickActionsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			{(picking || canPick) && (
				<button
					type="button"
					aria-pressed={picking}
					onClick={onToggle}
					className="font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary"
				>
					{t(picking ? "search.match.pickCancel" : match.linked ? "search.match.notThis" : "search.match.pick")}
				</button>
			)}
			{match.picked && (
				<button type="button" onClick={onForget} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
					{t("search.match.forget")}
				</button>
			)}
		</>
	);
}

/**
 * The series a search names (F2), leading the results: art, the Mincho title, one sentence on what is available, and how sure Enten is.
 * Under it, everything else with that name (`NamedSeries`). At 0.85 or above it states the match; below, it says it is a guess. *Pick series*
 * turns the covers under it into the choice, and a pick is kept for these words (`series_aliases`).
 *
 * Why the slow drift on the banner art: the RC banner is a still; this is the "more life" pass, and it is transform only, off with reduced motion.
 *
 * @example
 * ```tsx
 * <SeriesMatchBanner mode="anime" query="frieren" match={match} releases={summary} owned={owned} settling={false} />
 * ```
 */
export default function SeriesMatchBanner({ mode, query, match, releases, owned, settling, openPick = false }: SeriesMatchBannerProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const client = useQueryClient();
	const { open, opening } = useOpenSeries();

	// State
	const [picking, setPicking] = useState<boolean>(openPick);

	// Mutations
	const pick = useMutation({
		mutationFn: async (picked: SeriesCard) => seriesMatchPick(mode, query, refOf(picked)),
		onSuccess: (next) => {
			client.setQueryData(seriesMatchOptions(mode, query).queryKey, next);
			setPicking(false);
		},
	});
	const forget = useMutation({
		mutationFn: () => seriesMatchForget(mode, query),
		onSuccess: () => client.invalidateQueries({ queryKey: seriesMatchOptions(mode, query).queryKey }),
	});

	// Constants
	const { series } = match;
	const units = mode === "anime" ? series.episodes : series.chapters;
	const eyebrow = [series.titleNative, series.studio, series.year].filter(Boolean).join(" · ");
	// A guess can be picked too: that is how the user says it is right.
	const others = match.named.filter((one) => seriesKey(one) !== seriesKey(series) || (picking && !match.linked));
	const canPick = match.named.some((one) => seriesKey(one) !== seriesKey(series) || !match.linked);

	// Functions
	function sentence(): string {
		if (settling && releases.count === 0) return t("search.match.asking");
		if (releases.count === 0) return t("search.match.none");
		const lead = t("search.match.releases", { count: releases.count, sources: releases.sources });
		const best = releases.healthiest
			? t(releases.healthiest.quality ? "search.match.healthiest" : "search.match.healthiestGroup", {
					group: releases.healthiest.group,
					quality: releases.healthiest.quality ?? "",
				})
			: "";
		const batch = releases.batchBy ? t("search.match.batch", { group: releases.batchBy }) : "";
		return [lead, best, batch].filter(Boolean).join(" ");
	}

	function facts(): string | null {
		const parts: Array<string> = [];
		if (units !== null) parts.push(t(mode === "anime" ? "search.match.episodes" : "search.match.chapters", { count: units }));
		if (series.nextAiring) {
			const when = intl.formatDate(series.nextAiring.at, { weekday: "short", hour: "2-digit", minute: "2-digit" });
			parts.push(t("search.match.next", { when: series.nextAiring.about ? t("time.about", { when }) : when }));
		}
		return parts.length > 0 ? parts.join(" · ") : null;
	}

	return (
		<section aria-label={t("search.match.label")}>
			<div className="relative isolate overflow-hidden rounded-[28px] border border-border/60 bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05),0_18px_40px_-28px_rgb(0_0_0/0.5)]">
				{series.banner && <BannerArt src={series.banner} />}
				{/* The wash keeps the words on card colour and lets the art show on the right. */}
				<span
					aria-hidden
					className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,var(--card)_30%,color-mix(in_oklab,var(--card)_70%,transparent)_58%,color-mix(in_oklab,var(--card)_18%,transparent))]"
				/>
				<div className="flex items-center gap-6 p-6 max-sm:flex-col max-sm:items-start">
					<Cover series={series} className="h-40 w-28 shrink-0 rounded-[14px] shadow-[0_12px_28px_-14px_rgb(0_0_0/0.6)]" />
					<div className="flex max-w-176 min-w-0 flex-col gap-2">
						{eyebrow && <p className="text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">{eyebrow}</p>}
						<h2 className="font-heading text-[clamp(24px,3vw,36px)] leading-[1.1] font-semibold text-foreground">
							<button
								type="button"
								title={t("search.match.open")}
								aria-busy={opening !== null}
								onClick={(): void => void open(series, mode)}
								className={cn(FOCUS_RING, "rounded-md text-left decoration-primary decoration-2 underline-offset-4 hover:underline")}
							>
								{series.title}
							</button>
						</h2>
						<GlideHeight>
							<p role="status" className="max-w-[60ch] text-[15px] leading-relaxed text-foreground/80">
								{sentence()}
							</p>
						</GlideHeight>
						<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13.5px] text-foreground/80">
							<span className="rounded-full bg-foreground/8 px-3 py-1 font-medium text-foreground">
								{match.picked
									? t("search.match.picked")
									: t(match.linked ? "search.match.confidence" : "search.match.guess", { n: match.confidence.toFixed(2) })}
							</span>
							{facts() && <span>{facts()}</span>}
							<PickActions
								match={match}
								picking={picking}
								canPick={canPick}
								onToggle={(): void => setPicking((open) => !open)}
								onForget={(): void => forget.mutate()}
							/>
						</div>
					</div>
				</div>
			</div>
			<GlideHeight>
				<NamedSeries
					mode={mode}
					query={query}
					owned={owned}
					series={others}
					pickFailed={picking && pick.isError}
					pickingId={pick.isPending ? seriesKey(pick.variables) : null}
					onPick={picking ? (picked): void => pick.mutate(picked) : undefined}
				/>
			</GlideHeight>
		</section>
	);
}
