import { formatAge, formatUnitTag, qualityTags, type GetPhase } from "../utils/index.ts";
import { CaretDownIcon, SealCheckIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import SearchRowDetails from "./SearchRowDetails.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Chip from "@/components/ui/Chip.tsx";

import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SearchResultRowProps = {
	mode: Mode;
	hit: SearchHit;
	expanded: boolean;
	onGet: () => void;
	inLibrary: boolean;
	getPhase: GetPhase;
	onToggle: () => void;
	parsed: ParsedRelease | null;
	sourceNames: Readonly<Record<string, string>>;
};

type ReleaseTagsProps = { hit: SearchHit; mode: Mode; parsed: ParsedRelease | null; inLibrary: boolean };

/** Group, episode, quality, and whether it is trusted or already yours. */
function ReleaseTags({ hit, mode, parsed, inLibrary }: ReleaseTagsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const group = parsed?.group;
	const unit = formatUnitTag(parsed, mode);

	return (
		<div className="flex flex-wrap items-center gap-2">
			{group && <Chip className="border border-border/70 text-foreground/90">{group}</Chip>}
			{unit && <Chip className="bg-primary/10 text-primary tabular-nums">{unit}</Chip>}
			{qualityTags(parsed).map((tag) => (
				<Chip key={tag} className="border border-border/60 text-muted-foreground">
					{tag}
				</Chip>
			))}
			{hit.trusted && (
				<Chip className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
					<SealCheckIcon className="size-3" weight="fill" aria-hidden />
					{t("search.row.trusted")}
				</Chip>
			)}
			{inLibrary && <Chip className="bg-sky-500/10 text-sky-700 dark:text-sky-300">{t("search.row.inLibrary")}</Chip>}
		</div>
	);
}

/** Peers, size and age. */
function ReleaseFacts({ hit }: { hit: SearchHit }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const age = formatAge(hit.publishedUnix, Math.floor(Date.now() / 1000));

	return (
		<p className="mt-1 text-[12.5px] text-muted-foreground tabular-nums">
			{t("search.row.peers", { seeders: hit.seeders ?? 0, leechers: hit.leechers ?? 0 })}
			<span aria-hidden className="mx-1.5 text-border">
				·
			</span>
			{formatSizeBytes(hit.sizeBytes)}
			{age && (
				<>
					<span aria-hidden className="mx-1.5 text-border">
						·
					</span>
					{t("search.row.age", { age })}
				</>
			)}
		</p>
	);
}

function GetButton({ phase, disabled, onGet }: { phase: GetPhase; disabled: boolean; onGet: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const label = phase === "loading" ? t("search.row.getting") : phase === "queued" ? t("search.row.queued") : t("search.row.get");

	return (
		<Button
			size="sm"
			type="button"
			onClick={onGet}
			disabled={disabled || phase === "loading" || phase === "queued"}
			variant={phase === "queued" ? "secondary" : "default"}
			className={cn("h-9 shrink-0 rounded-full px-4", phase === "queued" && "opacity-80")}
		>
			{label}
		</Button>
	);
}

/**
 * One merged search row: parsed tags, source chips, seeders/leechers, age, Get; expands for details.
 *
 * @example
 * ```tsx
 * <SearchResultRow hit={hit} mode="anime" parsed={parsed} sourceNames={{}} inLibrary={false} expanded={false} getPhase="idle" onToggle={…} onGet={…} />
 * ```
 */
export default function SearchResultRow({ hit, mode, parsed, sourceNames, inLibrary, expanded, getPhase, onToggle, onGet }: SearchResultRowProps): ReactNode {
	// Constants
	const sourceIds = [hit.sourceId, ...hit.alsoOn];
	const sourceList = sourceIds.map((id) => sourceNames[id] ?? id).join(", ");

	return (
		<li className="border-b border-border/50 last:border-b-0">
			<div className="flex flex-wrap items-center gap-3 py-3.5 sm:flex-nowrap">
				<button type="button" aria-expanded={expanded} className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={onToggle}>
					<CaretDownIcon className={cn("mt-1 size-3.5 shrink-0 text-muted-foreground", expanded && "rotate-180")} weight="bold" aria-hidden />
					<div className="min-w-0 flex-1">
						<ReleaseTags hit={hit} mode={mode} parsed={parsed} inLibrary={inLibrary} />
						<p className="mt-1.5 min-w-0 truncate text-[14.5px] font-medium text-foreground">{parsed?.title?.trim() || hit.title}</p>
						<div className="mt-1.5 flex flex-wrap items-center gap-1.5">
							{sourceIds.map((id) => (
								<Chip key={id} className="border border-border/70 text-muted-foreground">
									{sourceNames[id] ?? id}
								</Chip>
							))}
						</div>
						<ReleaseFacts hit={hit} />
					</div>
				</button>
				<GetButton phase={getPhase} disabled={!hit.magnet} onGet={onGet} />
			</div>

			{expanded && <SearchRowDetails hit={hit} mode={mode} parsed={parsed} sourceList={sourceList} />}
		</li>
	);
}
