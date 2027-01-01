import { dayMark, leftText, tagOf, whenText } from "../utils/agenda.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { InkAccent, InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { effective } from "../utils/prefs.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { ruleText } from "../utils/words.ts";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import type { CalendarItem, NextOut, ReleasePrefs, RuleRow } from "@/api/Rules/index.ts";
import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { Mode } from "@/types/common.ts";

type FollowingHeroProps = {
	mode: Mode;
	now: number;
	rows: ReadonlyArray<RuleRow>;
	/** The first one that did not come yet. */
	first: CalendarItem | null;
	base: ReleasePrefs | undefined;
};

type Coming = { row: RuleRow; next: NextOut };

/** The koi's water starts a little over the surface, so a back can break it. */
const KOI_OVER = 20;
/** How many can be picked. */
const SHOWN = 3;

/** The one that comes first, then the others in the order they come. What came early is not next any more. */
function comingOf(rows: ReadonlyArray<RuleRow>, first: CalendarItem | null, now: number): Array<Coming> {
	const all = rows
		.flatMap((row) => (row.rule.enabled && row.next ? [{ row, next: row.next }] : []))
		.sort((a, b) => a.next.at - b.next.at)
		.filter(({ next }) => next.about || next.at > now);
	const lead = all.find(({ row }) => row.rule.seriesId === first?.series.seriesId);
	return lead && first ? [{ ...lead, next: first.next }, ...all.filter((one) => one !== lead)] : all;
}

/**
 * The hero of Following: what comes out next, how long until then and what its rule takes. The two after it stand beside it and can be picked.
 *
 * Trap: one height whatever there is, so the page under it does not move from one to the next.
 *
 * @example
 * ```tsx
 * <FollowingHero mode="anime" now={now} rows={rows} first={overview.next} base={base} />
 * ```
 */
export default function FollowingHero({ mode, now, rows, first, base }: FollowingHeroProps): ReactNode {
	// State
	const [picked, setPicked] = useState<number | null>(null);

	// Hooks
	const words = useIntl();
	const { anchorRef, stage } = useSkyStage();

	// Constants
	const { t } = words;
	const coming = comingOf(rows, first, now).slice(0, SHOWN);
	const only = coming.length === 1 ? coming[0] : undefined;
	const shown = coming.find(({ row }) => row.rule.seriesId === picked) ?? coming[0];

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	function renderCopy(): ReactNode {
		if (!shown) {
			return (
				<InkHeroCopy
					titleAs="h2"
					descriptionOnMobile
					eyebrow={t("following.hero.next")}
					title={
						<>
							<span className="block">{t("following.hero.none")}</span>
							<InkAccent>{t("following.hero.none.accent")}</InkAccent>
						</>
					}
				>
					{t("following.hero.none.body", { mode })}
				</InkHeroCopy>
			);
		}
		const { row, next } = shown;
		return (
			<InkHeroCopy
				titleAs="h2"
				descriptionOnMobile
				eyebrow={`${t("following.hero.next")} · ${whenText(next, words, now)}`}
				title={
					<>
						<Link
							title={row.series.title}
							to={seriesPath(row.rule.seriesId)}
							className={cn(FOCUS_RING, "-mb-[0.15em] line-clamp-2 rounded-md pb-[0.15em] underline-offset-4 hover:underline")}
						>
							{[row.series.title, tagOf(next, mode)].filter(Boolean).join(" ")}
						</Link>
						<InkAccent>
							<span role="timer" className="tabular-nums">
								{leftText(next, words, now)}
							</span>
						</InkAccent>
					</>
				}
			>
				{base && <span className="line-clamp-3">{ruleText(effective(row.rule.prefs, base), mode, next, t)}</span>}
			</InkHeroCopy>
		);
	}

	return (
		<InkCard
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			glyph={dayMark(shown?.next.at ?? now)}
			className="mb-0 max-md:mb-0"
			cardClassName="@container rounded-3xl p-0"
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
		>
			<InkTextWash />
			<div data-following-hero className="relative flex gap-8 px-6 py-6 max-md:px-4 @max-[50rem]:flex-col @max-[50rem]:gap-4">
				<div ref={anchorRef} className="flex h-64 w-full max-w-[34rem] min-w-0 items-center @max-[50rem]:h-auto @max-[50rem]:min-h-56">
					<div className="w-full min-w-0">{renderCopy()}</div>
				</div>
				{coming.length > 1 && (
					<ul
						data-sky-aside
						aria-label={t("following.hero.pick")}
						className="m-0 ml-auto flex w-72 shrink-0 list-none flex-col justify-center gap-2 p-0 @max-[50rem]:w-full"
					>
						{coming.map((one) => {
							const { row, next } = one;
							const on = one === shown;
							return (
								<li key={row.rule.seriesId}>
									<button
										type="button"
										aria-pressed={on}
										onClick={(): void => setPicked(row.rule.seriesId)}
										className={cn(
											FOCUS_RING,
											"flex h-18 w-full items-center gap-3 rounded-[20px] border bg-card/90 px-3 text-left transition-colors",
											on ? "border-primary" : "border-border/70 hover:border-foreground/30",
										)}
									>
										<ShelfPicture item={row.series} className="h-13 w-9.5 shrink-0 rounded-lg" />
										<span className="min-w-0 flex-1">
											<span className="block truncate text-[14px] font-semibold">{row.series.title}</span>
											<span className="mt-0.5 block truncate text-[13px] text-foreground/75 tabular-nums">
												{[tagOf(next, mode), leftText(next, words, now)].filter(Boolean).join(" · ")}
											</span>
										</span>
										{on && <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />}
									</button>
								</li>
							);
						})}
					</ul>
				)}
				{only && (
					<div data-sky-aside className="ml-auto flex shrink-0 items-center @max-[50rem]:hidden">
						<ShelfPicture item={only.row.series} className="h-58 w-41 rounded-[20px] ring-1 ring-foreground/10" />
					</div>
				)}
			</div>
		</InkCard>
	);
}
