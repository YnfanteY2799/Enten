import { dateParts, seasonText, usualMinutes, whenText } from "../utils/words.ts";
import { DownloadSimpleIcon, FolderOpenIcon, InfoIcon } from "@phosphor-icons/react";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { longText } from "@/components/pages/Library/utils/words.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import MarkChips from "@/components/pages/Library/parts/MarkChips.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { genreName } from "@/utils/i18n/genre.ts";
import { EYEBROW, PRIMARY } from "./card.ts";
import FoldCard from "./FoldCard.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";
import type { ReactNode } from "react";

/** Other names shown. AniList can have twenty, most of them in scripts nobody here reads. */
const MOST_NAMES = 3;

type Row = readonly [name: string, value: ReactNode];

/** The words of a list with how often each comes, the most common first: "1080p", or "1080p (12), 720p (1)". */
function tally(words: ReadonlyArray<string | null>): string | null {
	const counts = new Map<string, number>();
	for (const word of words) if (word) counts.set(word, (counts.get(word) ?? 0) + 1);
	const sorted = [...counts].sort((a, b) => b[1] - a[1]);
	if (sorted.length < 2) return sorted[0]?.[0] ?? null;
	return sorted.map(([word, count]) => `${word} (${String(count)})`).join(", ");
}

function Rows({ title, rows }: { title?: string; rows: ReadonlyArray<Row> }): ReactNode {
	const { t } = useIntl();
	const shown = rows.filter(([, value]) => value !== null && value !== "" && value !== undefined);
	if (shown.length === 0) return null;
	return (
		<div>
			{title && <h3 className={cn(EYEBROW, "mb-1")}>{title}</h3>}
			<dl className="m-0 text-[13.5px]">
				{shown.map(([name, value]) => (
					<div key={name} className="flex items-baseline justify-between gap-4 border-b border-border/40 py-2 last:border-b-0">
						<dt className="shrink-0 text-muted-foreground">{t(`series.info.${name}`)}</dt>
						<dd className="m-0 min-w-0 text-right font-medium text-pretty wrap-anywhere tabular-nums">{value}</dd>
					</div>
				))}
			</dl>
		</div>
	);
}

type DetailCardProps = { page: SeriesPageModel; side: SideColumn; onGetMissing: () => void };

/**
 * *Detailed info*: what of the series is on this computer, with *Get missing* and its folder; the facts of the series; and your time with it.
 *
 * @example
 * ```tsx
 * <DetailCard page={page} side={side} onGetMissing={() => setGetting(true)} />
 * ```
 */
export default function DetailCard({ page, side, onGetMissing }: DetailCardProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t, intl } = words;
	const { detail, item, units, volumes, specials, missing, releasesState, total } = page;
	const { bytes, extras, counted, series, author, mode, folder, synonyms } = detail;
	const { studio, year, format, status, episodes, chapters, genres, nextAiring, titleNative, titleRomaji, title } = series;
	const files = [...new Map([...units, ...volumes, ...specials].flatMap(({ file }) => (file && !file.missing ? [[file.id, file] as const] : []))).values()];
	const count = files.length + extras.filter((file) => !file.missing && !files.some(({ id }) => id === file.id)).length;
	const out = units.filter((unit) => unit.state !== "upcoming");
	const here = out.filter(({ file }) => file && !file.missing).length;
	const minutes = usualMinutes(units);
	const dates = units.flatMap(({ airedAt }) => (airedAt === null ? [] : [airedAt])).sort((a, b) => a - b);
	const [first, last] = [dates[0], dates[dates.length - 1]];
	const day = (at: number | null | undefined): string | null => (at ? intl.formatDate(at, dateParts(at)) : null);
	const names = [...new Set([titleRomaji, ...synonyms])].filter((name) => name && name !== title && name !== titleNative).slice(0, MOST_NAMES);
	const onDisk = count === 0 ? t("series.disk.none") : t("series.disk.some", { size: formatSizeBytes(bytes), count });

	const about: ReadonlyArray<Row> = [
		["studio", mode === "anime" ? studio : null],
		["author", mode === "manga" ? author : null],
		["season", mode === "anime" ? seasonText(series, t) : year],
		["status", status && t("series.airing", { status, mode })],
		["aired", mode === "anime" && first !== undefined && last !== undefined && first !== last ? `${day(first) ?? ""} – ${day(last) ?? ""}` : null],
		["next", nextAiring && whenText(nextAiring.at, words)],
		["format", format && [t("library.format", { format }), minutes !== null && t("series.each", { n: minutes })].filter(Boolean).join(" · ")],
		["episodes", episodes],
		["chapters", chapters],
		["volumes", series.volumes],
		["runtime", mode === "anime" && minutes !== null && total !== null && total > 1 ? longText(minutes * total, t) : null],
		["genres", genres.map((genre) => genreName(genre, t)).join(", ")],
		["native", titleNative !== title ? titleNative : null],
		["names", names.join(" · ")],
	];
	const yours: ReadonlyArray<Row> = item
		? [
				["added", day(item.addedAt)],
				["started", day(item.startedAt)],
				["finished", day(item.completedAt)],
				["last", day(item.lastActivityAt)],
				["repeats", item.repeats > 0 ? t("series.info.repeats.times", { count: item.repeats }) : null],
				["again", day(item.againSince)],
			]
		: [];

	return (
		<FoldCard id="details" side={side} icon={InfoIcon} title={t("series.info")} summary={count === 0 ? undefined : formatSizeBytes(bytes)}>
			<div className="flex flex-col gap-5">
				<div>
					<h3 className={EYEBROW}>{t("series.disk")}</h3>
					<div className="mt-1.5 flex items-center justify-between gap-3">
						<p className="text-[14.5px] font-semibold tabular-nums">{onDisk}</p>
						{out.length > 0 && here > 0 && (
							<p className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{t("series.disk.of", { here, total: out.length })}</p>
						)}
					</div>
					{out.length > 0 && here > 0 && (
						<span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-foreground/12">
							<span
								className="block size-full origin-left rounded-full bg-primary transition-transform duration-500"
								style={{ transform: `scaleX(${String(here / out.length)})` }}
							/>
						</span>
					)}
					<MarkChips marks={item?.marks ?? []} className="mt-3" />
					<div className="mt-2 empty:hidden">
						<Rows
							rows={[
								["quality", tally(files.map(({ resolution }) => resolution))],
								["group", tally(files.map(({ group }) => group))],
							]}
						/>
					</div>
					{folder && (
						<button
							type="button"
							title={folder}
							disabled={!files[0]}
							onClick={(): void => void (files[0] && revealFiles(files[0].path, t("series.file.gone")))}
							className={cn(
								FOCUS_RING,
								"mt-2 flex w-full items-center gap-2.5 rounded-[14px] bg-foreground/5 px-3 py-2 text-left transition-colors enabled:hover:bg-foreground/10",
							)}
						>
							<FolderOpenIcon aria-hidden weight="bold" className="size-4 shrink-0 text-muted-foreground" />
							<span className="sr-only">{t("series.more.folder")}: </span>
							<span className="min-w-0 truncate font-mono text-[12px] [direction:rtl]">
								<bdi>{folder}</bdi>
							</span>
						</button>
					)}
					{missing.length > 0 && releasesState !== "off" && (
						<button type="button" onClick={onGetMissing} className={cn(FOCUS_RING, PRIMARY, "mt-3 h-10 w-full justify-center text-[14px]")}>
							<DownloadSimpleIcon aria-hidden weight="bold" className="size-4 shrink-0" />
							{t("series.missing.get", { kind: counted, count: missing.length })}
						</button>
					)}
				</div>
				<Rows title={t("series.info.about")} rows={about} />
				<Rows title={t("series.info.yours")} rows={yours} />
			</div>
		</FoldCard>
	);
}
