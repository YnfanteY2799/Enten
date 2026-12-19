import { formatSizeBytes } from "@/utils/functions/format.ts";
import { formatAge, formatUnitTag, qualityTags, type GetPhase } from "../utils/index.ts";
import { torrentInspect, type TorrentMetadata } from "@/api/Torrents/index.ts";
import { CaretDownIcon, SealCheckIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";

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

/**
 * One merged search row: parsed tags, source chips, seeders/leechers, age, Get; expands for details.
 *
 * @example
 * ```tsx
 * <SearchResultRow hit={hit} mode="anime" parsed={parsed} sourceNames={{}} inLibrary={false} expanded={false} getPhase="idle" onToggle={…} onGet={…} />
 * ```
 */
export default function SearchResultRow({ hit, mode, parsed, sourceNames, inLibrary, expanded, getPhase, onToggle, onGet }: SearchResultRowProps): ReactNode {
	// State
	const [meta, setMeta] = useState<TorrentMetadata | null>(null);
	const [metaError, setMetaError] = useState<string | null>(null);
	const [metaBusy, setMetaBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const sourceIds = [hit.sourceId, ...hit.alsoOn];
	const canGet = Boolean(hit.magnet) && getPhase !== "loading" && getPhase !== "queued";
	const getLabel = getPhase === "loading" ? t("search.row.getting") : getPhase === "queued" ? t("search.row.queued") : t("search.row.get");
	const group = parsed?.group ?? null;
	const unit = formatUnitTag(parsed, mode);
	const tags = qualityTags(parsed);
	const age = formatAge(hit.publishedUnix, Math.floor(Date.now() / 1000));
	const cleanTitle = parsed?.title?.trim() || hit.title;

	// Effects
	useEffect(() => {
		if (!expanded || !hit.magnet || !isTauriRuntime()) {
			setMeta(null);
			setMetaError(null);
			setMetaBusy(false);
			return;
		}
		let cancelled = false;
		setMetaBusy(true);
		setMetaError(null);
		void torrentInspect({ magnet: hit.magnet })
			.then((result) => {
				if (cancelled) return;
				setMeta(result);
			})
			.catch(() => {
				if (cancelled) return;
				setMeta(null);
				setMetaError(t("search.row.filesError"));
			})
			.finally(() => {
				if (!cancelled) setMetaBusy(false);
			});
		return (): void => {
			cancelled = true;
		};
	}, [expanded, hit.magnet, t]);

	return (
		<li className="border-b border-border/50 last:border-b-0">
			<div className="flex flex-wrap items-center gap-3 py-3.5 sm:flex-nowrap">
				<button type="button" aria-expanded={expanded} className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={onToggle}>
					<CaretDownIcon className={cn("mt-1 size-3.5 shrink-0 text-muted-foreground", expanded && "rotate-180")} weight="bold" aria-hidden />
					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-center gap-2">
							{group && <span className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] font-medium text-foreground/90">{group}</span>}
							{unit && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary tabular-nums">{unit}</span>}
							{tags.map((tag) => (
								<span key={tag} className="rounded-full border border-border/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
									{tag}
								</span>
							))}
							{hit.trusted && (
								<span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
									<SealCheckIcon className="size-3" weight="fill" aria-hidden />
									{t("search.row.trusted")}
								</span>
							)}
							{inLibrary && (
								<span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
									{t("search.row.inLibrary")}
								</span>
							)}
						</div>
						<p className="mt-1.5 min-w-0 truncate text-[14.5px] font-medium text-foreground">{cleanTitle}</p>
						<div className="mt-1.5 flex flex-wrap items-center gap-1.5">
							{sourceIds.map((id) => (
								<span key={id} className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
									{sourceNames[id] ?? id}
								</span>
							))}
						</div>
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
					</div>
				</button>
				<Button
					size="sm"
					type="button"
					onClick={onGet}
					disabled={!canGet}
					variant={getPhase === "queued" ? "secondary" : "default"}
					className={cn("h-9 shrink-0 rounded-full px-4", getPhase === "queued" && "opacity-80")}
				>
					{getLabel}
				</Button>
			</div>

			{expanded && (
				<div className="pb-4 pl-6">
					<div className="rounded-2xl border border-border/60 bg-muted/20 px-4 py-3.5">
						<dl className="grid gap-2 text-[12.5px] sm:grid-cols-[7rem_1fr]">
							<dt className="text-muted-foreground">{t("search.row.raw")}</dt>
							<dd className="font-mono text-[12px] break-all text-foreground/90">{hit.title}</dd>
							{hit.infohash && (
								<>
									<dt className="text-muted-foreground">{t("search.row.infohash")}</dt>
									<dd className="font-mono text-[12px] break-all text-foreground/90">{hit.infohash}</dd>
								</>
							)}
							{parsed && (
								<>
									<dt className="text-muted-foreground">{t("search.row.parsed")}</dt>
									<dd className="text-foreground/90">
										{[parsed.group, formatUnitTag(parsed, mode), ...qualityTags(parsed), parsed.isBatch ? t("search.filters.batchesOnly") : null]
											.filter(Boolean)
											.join(" · ") || "—"}
									</dd>
								</>
							)}
							<dt className="text-muted-foreground">{t("search.row.sources")}</dt>
							<dd className="text-[12px] text-foreground/90">{sourceIds.map((id) => sourceNames[id] ?? id).join(", ")}</dd>
						</dl>

						<div className="mt-3 border-t border-border/50 pt-3">
							<p className="mb-2 text-[12px] font-medium text-muted-foreground">{t("search.row.files")}</p>
							{metaBusy && <p className="text-[12.5px] text-muted-foreground">{t("search.row.filesLoading")}</p>}
							{metaError && (
								<p role="status" className="text-[12.5px] text-muted-foreground">
									{metaError}
								</p>
							)}
							{meta && (
								<ul className="max-h-40 space-y-1 overflow-y-auto text-[12.5px]">
									{meta.files.slice(0, 40).map((file) => (
										<li key={file.index} className="flex justify-between gap-3 tabular-nums">
											<span className="min-w-0 truncate text-foreground/90">{file.path}</span>
											<span className="shrink-0 text-muted-foreground">{formatSizeBytes(file.sizeBytes)}</span>
										</li>
									))}
									{meta.files.length > 40 && <li className="text-muted-foreground">{t("search.row.filesMore", { count: meta.files.length - 40 })}</li>}
								</ul>
							)}
							{!hit.magnet && !metaBusy && <p className="text-[12.5px] text-muted-foreground">{t("search.row.noMagnet")}</p>}
						</div>
					</div>
				</div>
			)}
		</li>
	);
}
