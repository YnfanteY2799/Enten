import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { RULES_KEY, radarList, type CalendarItem, type RadarItem, type RadarOut } from "@/api/Rules/index.ts";
import { leftText, releasesPath, tagOf, whenText } from "../utils/agenda.ts";
import { relative, unitTag } from "@/components/pages/Home/utils/words.ts";
import { ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { whyText } from "../utils/words.ts";
import StateMark from "./StateMark.tsx";
import { Link } from "react-router";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** As many as `radar_list` answers with at a time. */
const PAGE = 50;
/** After these there is nothing to get. */
const GOT: ReadonlySet<string> = new Set(["grab", "upgrade"]);

/** What a release is called, without its group, its quality and its ending: what a search finds it by. */
function plainName(title: string): string {
	return title
		.replace(/\.\w{2,4}$/, "")
		.replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

const isOut = (one: RadarItem): one is RadarOut => one.kind === "out";

function Row({ series, title, line, note, get }: { series: SeriesCard | null; title: string; line: ReactNode; note?: string; get?: string }): ReactNode {
	// Hooks
	const { t } = useIntl();

	return (
		<li className="flex min-w-0 items-center gap-3.5 py-3">
			{series && <ShelfPicture item={series} className="h-15 w-10.5 shrink-0 rounded-[10px] ring-1 ring-foreground/10" />}
			<div className="min-w-0 flex-1">
				<p title={title} className="truncate text-[15px] font-semibold">
					{title}
				</p>
				<p className="flex flex-wrap items-center gap-x-2 text-[13.5px] text-foreground/80 tabular-nums">{line}</p>
				{note && <p className="text-[13px] leading-snug text-pretty text-muted-foreground">{note}</p>}
			</div>
			{get && (
				<Link
					to={get}
					aria-label={t("following.radar.getLabel", { name: title })}
					className={cn(
						FOCUS_RING,
						"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13px] font-medium transition-colors hover:bg-foreground/5",
					)}
				>
					<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
					{t("rules.answer.get")}
				</Link>
			)}
		</li>
	);
}

/**
 * *Radar*: what is expected in the next 14 days, and what came out in the last 14 with what its rule made of it. *Get* searches for it again,
 * because links are not kept.
 *
 * @example
 * ```tsx
 * <RadarTab mode="anime" now={now} />
 * ```
 */
export default function RadarTab({ mode, now }: { mode: Mode; now: number }): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;
	const { data, error, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
		enabled: isTauriRuntime(),
		initialPageParam: null as number | null,
		queryKey: [RULES_KEY, mode, "radar"],
		queryFn: ({ pageParam }) => radarList(mode, pageParam),
		getNextPageParam: (last) => {
			const out = last.filter(isOut);
			return out.length < PAGE ? null : (out[out.length - 1]?.decision.id ?? null);
		},
	});

	// Constants
	const all = data?.pages.flat() ?? [];
	const expected = all.flatMap((one) => (one.kind === "expected" ? [one.item] : []));
	const out = all.filter(isOut);

	// Functions
	function renderExpected({ series, next, state }: CalendarItem): ReactNode {
		return (
			<Row
				key={series.seriesId}
				series={series}
				title={series.title}
				line={
					<>
						{[tagOf(next, mode), whenText(next, words, now), next.at > now && t("following.in", { left: leftText(next, words, now) })]
							.filter(Boolean)
							.join(" · ")}
						<StateMark mode={mode} state={state} />
					</>
				}
			/>
		);
	}

	function renderOut({ decision, series }: RadarOut): ReactNode {
		const { id, unit, group, publishedAt, at, title } = decision;
		const tag = unit && unitTag(unit.number, mode, unit.kind === "volume" ? "volume" : undefined);
		return (
			<Row
				key={id}
				series={series}
				title={series?.title ?? title}
				note={whyText(decision, words)}
				line={[tag, t(`rules.did.${decision.decision}`), group, relative(Math.min(publishedAt ?? at, now), intl, now)].filter(Boolean).join(" · ")}
				get={GOT.has(decision.decision) ? undefined : series ? releasesPath(series, unit?.number ?? null) : `/Search?q=${encodeURIComponent(plainName(title))}`}
			/>
		);
	}

	if (error) return <FormError className="py-6">{ipcMessage(error, t("undo.failed"))}</FormError>;
	if (!data) return <div aria-hidden className="min-h-72" />;
	return (
		<div data-radar className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
			<section aria-labelledby="radar-expected">
				<h3 id="radar-expected" className="font-heading text-[19px] font-bold">
					{t("following.radar.expected")}
				</h3>
				<p className="text-[13.5px] text-muted-foreground">{t("following.radar.expected.hint")}</p>
				{expected.length > 0 ? (
					<ul className="m-0 mt-2 list-none divide-y divide-border/50 p-0">{expected.map(renderExpected)}</ul>
				) : (
					<p className="mt-4 text-[14px] text-pretty text-muted-foreground">{t("following.radar.expected.none", { mode })}</p>
				)}
			</section>
			<section aria-labelledby="radar-out">
				<h3 id="radar-out" className="font-heading text-[19px] font-bold">
					{t("following.radar.out")}
				</h3>
				<p className="text-[13.5px] text-muted-foreground">{t("following.radar.out.hint")}</p>
				{out.length > 0 ? (
					<ul className="m-0 mt-2 list-none divide-y divide-border/50 p-0">{out.map(renderOut)}</ul>
				) : (
					<p className="mt-4 text-[14px] text-pretty text-muted-foreground">{t("following.radar.out.none")}</p>
				)}
				{hasNextPage && (
					<Button
						type="button"
						variant="outline"
						disabled={isFetchingNextPage}
						onClick={(): void => void fetchNextPage()}
						className="mt-3 h-9 rounded-full px-4 text-[13px]"
					>
						{t("rules.log.more")}
					</Button>
				)}
			</section>
		</div>
	);
}
