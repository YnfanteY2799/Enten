import { cn, formatSizeBytes, sourceMonogram } from "@/utils/functions/helpers.ts";
import { formatAge, formatUnitTag, qualityTags } from "../utils/index.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { SealCheckIcon } from "@phosphor-icons/react";
import LanguageBadges from "./LanguageBadges.tsx";
import SignBadges from "./SignBadges.tsx";

import type { ReleaseSigns, SearchHit } from "@/api/Search/index.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** Seeder health, by count: plenty, fine, thin, none. */
function seedTone(seeders: number | null): string {
	if (seeders === null) return "text-muted-foreground";
	if (seeders === 0) return "text-red-600 dark:text-red-400";
	if (seeders < 5) return "text-amber-700 dark:text-amber-300";
	if (seeders >= 50) return "text-emerald-700 dark:text-emerald-300";
	return "text-foreground/85";
}

function Dot(): ReactNode {
	return (
		<span aria-hidden className="text-border">
			·
		</span>
	);
}

/** How many share it: seeders in the colour of their health, and who is still downloading. */
function Peers({ seeders, leechers }: Pick<SearchHit, "seeders" | "leechers">): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();

	// Constants
	const dead = seeders === 0;

	return (
		<span className={cn("font-medium", seedTone(seeders))} title={t("search.row.peers", { seeders: seeders ?? 0, leechers: leechers ?? 0 })}>
			{dead ? t("search.row.dead") : `↑ ${intl.formatNumber(seeders ?? 0)}`}
			{!dead && leechers !== null && leechers > 0 && <span className="ml-1.5 font-normal text-muted-foreground">↓ {intl.formatNumber(leechers)}</span>}
		</span>
	);
}

type RowFactsProps = {
	mode: Mode;
	hit: SearchHit;
	parsed: ParsedRelease | null;
	signs: ReleaseSigns | null;
	inLibrary: boolean;
	/** The source the row names. */
	source: string;
	/** The others that have it, too. */
	others: ReadonlyArray<string>;
};

/**
 * The line of facts of a result row: where it is from (+N more sources), group, episode, quality, size, seeder health, age.
 *
 * @example
 * ```tsx
 * <RowFacts mode="anime" hit={hit} parsed={parsed} signs={null} inLibrary={false} source="Nyaa" others={[]} />
 * ```
 */
export default function RowFacts({ mode, hit, parsed, signs, inLibrary, source, others }: RowFactsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const unit = formatUnitTag(parsed, mode, t);
	const tags = qualityTags(parsed);
	const age = formatAge(hit.publishedUnix, Math.floor(Date.now() / 1000));

	return (
		<span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
			<span className="inline-flex items-center gap-1.5 rounded-full bg-foreground/[0.05] py-0.5 pr-2 pl-0.5 text-foreground/85">
				<span className="grid size-[18px] place-items-center rounded-full bg-primary/15 font-heading text-[8.5px] font-bold text-primary">
					{sourceMonogram(source)}
				</span>
				{source}
				{others.length > 0 && (
					<span title={others.join(", ")} className="rounded-full bg-primary/12 px-1.5 text-[11px] font-semibold text-primary">
						{t("search.row.alsoOn", { count: others.length })}
					</span>
				)}
			</span>
			{parsed?.group && <span className="font-semibold text-foreground/90">{parsed.group}</span>}
			{unit && <span className="rounded-md bg-primary/10 px-1.5 font-medium text-primary">{unit}</span>}
			{tags.length > 0 && <span>{tags.join(" · ")}</span>}
			<LanguageBadges languages={parsed?.languages} />
			{hit.sizeBytes !== null && (
				<>
					<Dot />
					<span>{formatSizeBytes(hit.sizeBytes)}</span>
				</>
			)}
			<Dot />
			<Peers seeders={hit.seeders} leechers={hit.leechers} />
			{age && (
				<>
					<Dot />
					<span>{age}</span>
				</>
			)}
			{hit.trusted && (
				<span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
					<SealCheckIcon aria-hidden weight="fill" className="size-3.5" />
					{t("search.row.trusted")}
				</span>
			)}
			{hit.remake && <span className="rounded-md bg-amber-500/12 px-1.5 font-medium text-amber-800 dark:text-amber-300">{t("search.row.remake")}</span>}
			<SignBadges mode={mode} signs={signs} inLibrary={inLibrary} />
		</span>
	);
}
