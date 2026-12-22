import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { formatUnitTag, qualityTags } from "../utils/index.ts";
import useMagnetFiles from "../utils/useMagnetFiles.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SearchRowDetailsProps = {
	mode: Mode;
	hit: SearchHit;
	/** Names of every source that has this release. */
	sourceList: string;
	parsed: ParsedRelease | null;
};

/** Longest file list shown; the rest is a count. */
const MAX_FILES = 40;

function parsedSummary(parsed: ParsedRelease, mode: Mode, batchLabel: string): string {
	return [parsed.group, formatUnitTag(parsed, mode), ...qualityTags(parsed), parsed.isBatch ? batchLabel : null].filter(Boolean).join(" · ");
}

function MagnetFileList({ magnet }: { magnet: string | null }): ReactNode {
	// Hooks
	const t = useT();
	const preview = useMagnetFiles(magnet);

	return (
		<div className="mt-3 border-t border-border/50 pt-3">
			<p className="mb-2 text-[12px] font-medium text-muted-foreground">{t("search.row.files")}</p>
			{preview.status === "loading" && <p className="text-[12.5px] text-muted-foreground">{t("search.row.filesLoading")}</p>}
			{preview.status === "failed" && (
				<p role="status" className="text-[12.5px] text-muted-foreground">
					{t("search.row.filesError")}
				</p>
			)}
			{preview.status === "ready" && (
				<ul className="max-h-40 space-y-1 overflow-y-auto text-[12.5px]">
					{preview.files.slice(0, MAX_FILES).map((file) => (
						<li key={file.index} className="flex justify-between gap-3 tabular-nums">
							<span className="min-w-0 truncate text-foreground/90">{file.path}</span>
							<span className="shrink-0 text-muted-foreground">{formatSizeBytes(file.sizeBytes)}</span>
						</li>
					))}
					{preview.files.length > MAX_FILES && (
						<li className="text-muted-foreground">{t("search.row.filesMore", { count: preview.files.length - MAX_FILES })}</li>
					)}
				</ul>
			)}
			{!magnet && <p className="text-[12.5px] text-muted-foreground">{t("search.row.noMagnet")}</p>}
		</div>
	);
}

/**
 * Expanded part of a search row: raw name, infohash, what was parsed, sources, and the files behind the magnet.
 *
 * Trap: mount it only while the row is open. Mounting asks peers for the file list.
 *
 * @example
 * ```tsx
 * {expanded && <SearchRowDetails hit={hit} mode="anime" parsed={parsed} sourceList="Feed A, Feed B" />}
 * ```
 */
export default function SearchRowDetails({ hit, mode, parsed, sourceList }: SearchRowDetailsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="pt-1 pb-4 pl-[3.25rem] max-sm:pl-0">
			<div className="rounded-2xl border border-border/60 bg-card/60 px-4 py-3.5">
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
							<dd className="text-foreground/90">{parsedSummary(parsed, mode, t("search.filters.batchesOnly")) || "—"}</dd>
						</>
					)}
					<dt className="text-muted-foreground">{t("search.row.sources")}</dt>
					<dd className="text-[12px] text-foreground/90">{sourceList}</dd>
				</dl>

				<MagnetFileList magnet={hit.magnet} />
			</div>
		</div>
	);
}
