import { formatAge, formatUnitTag } from "@/components/pages/Search/utils/index.ts";
import LanguageBadges from "@/components/pages/Search/parts/LanguageBadges.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { SealCheckIcon } from "@phosphor-icons/react";
import { isPack } from "./releases.ts";

import type { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import type { Compared } from "./useComparison.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ComparedRow = { name: string; value: (one: Compared) => ReactNode };

/** The best of its row, when they differ. */
const TOP = "font-semibold text-emerald-700 dark:text-emerald-400";

const lines = ({ parsed }: Compared): number => Number.parseInt(parsed.resolution ?? "", 10) || 0;
const seeders = ({ release }: Compared): number => release?.hit.seeders ?? 0;

/** Whether `one` has more than another of `all`. */
function leads(one: Compared, all: ReadonlyArray<Compared>, by: (one: Compared) => number): boolean {
	const values = all.map(by);
	return by(one) === Math.max(...values) && by(one) > Math.min(...values);
}

/**
 * The rows of the comparison, by the last part of their name in the locales (`series.compare.size`). A value nobody knows is `null`, and a row
 * without any is left out.
 *
 * @example
 * ```ts
 * comparedRows("anime", picked, { t, intl }).map(({ name, value }) => picked.map(value));
 * ```
 */
export function comparedRows(
	mode: Mode,
	all: ReadonlyArray<Compared>,
	{ t, intl }: Pick<ReturnType<typeof useIntl>, "t" | "intl">,
): ReadonlyArray<ComparedRow> {
	const video = [
		{ name: "video", value: ({ parsed }: Compared): ReactNode => parsed.videoCodec ?? null },
		{ name: "audio", value: ({ parsed }: Compared): ReactNode => parsed.audio ?? null },
	];
	const rows: ReadonlyArray<ComparedRow> = [
		{
			name: "quality",
			value: (one) => {
				if (mode === "manga") return t(`series.quality.${/digital/i.test(one.name) ? "digital" : "scan"}`);
				const text = [one.parsed.source, one.parsed.resolution && `${one.parsed.resolution.replace(/p$/, "")}p`].filter(Boolean).join(" ");
				return text ? <span className={cn(leads(one, all, lines) && TOP)}>{text}</span> : null;
			},
		},
		{ name: "size", value: ({ sizeBytes }) => (sizeBytes === null ? null : formatSizeBytes(sizeBytes)) },
		{
			name: "holds",
			value: ({ release, parsed }) =>
				release && isPack(release) ? (formatUnitTag(parsed, mode, t) ?? t("series.releases.pack")) : t("series.compare.one", { mode }),
		},
		...(mode === "anime" ? video : []),
		{
			name: "languages",
			value: ({ parsed }) =>
				parsed.languages ? (
					<span className="flex flex-wrap gap-1">
						<LanguageBadges languages={parsed.languages} />
					</span>
				) : (
					(parsed.subsLang ?? null)
				),
		},
		{
			name: "seeders",
			value: (one) => {
				const count = one.release?.hit.seeders ?? null;
				return count === null ? null : <span className={cn("tabular-nums", leads(one, all, seeders) && TOP)}>{intl.formatNumber(count)}</span>;
			},
		},
		{ name: "age", value: ({ release }) => (release && formatAge(release.hit.publishedUnix, Date.now() / 1000)) ?? null },
		{
			name: "trust",
			value: ({ release }) =>
				release?.hit.trusted ? (
					<span className="inline-flex items-center gap-1.5">
						<SealCheckIcon aria-hidden weight="fill" className="size-4 text-primary" />
						{t("search.row.trusted")}
					</span>
				) : null,
		},
	];
	return rows.filter(({ value }) => all.some((one) => value(one) !== null));
}
