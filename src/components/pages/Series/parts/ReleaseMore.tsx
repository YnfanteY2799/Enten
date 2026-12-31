import { ArrowSquareOutIcon, CheckIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import useCopied from "@/components/pages/Search/utils/useCopied.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { openUrl } from "@tauri-apps/plugin-opener";
import { cn } from "@/utils/functions/helpers.ts";

import type { SearchHit } from "@/api/Search/index.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

const BUTTON = cn(
	FOCUS_RING,
	"inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/8 px-3 text-[12.5px] font-semibold transition-colors hover:bg-foreground/15",
);

/**
 * What a row of the release picker opens to: the whole name of the release, who lists it and how many share it, its link and its page.
 *
 * @example
 * ```tsx
 * <ReleaseMore hit={release.hit} sources={page.sources} />
 * ```
 */
export default function ReleaseMore({ hit, sources }: { hit: SearchHit; sources: ReadonlyArray<Source> }): ReactNode {
	// Hooks
	const t = useT();
	const [copied, copy] = useCopied();

	// Constants
	const { title, magnet, detailsUrl, seeders, leechers, remake } = hit;
	const page = detailsUrl && /^https?:\/\//i.test(detailsUrl) ? detailsUrl : null;
	const names = [hit.sourceId, ...hit.alsoOn].map((id) => sources.find((source) => source.id === id)?.name ?? id);

	return (
		<div data-release-more className="flex flex-col gap-2 border-t border-border/50 pt-2.5 text-[12.5px]">
			<p className="font-mono leading-snug wrap-anywhere select-text">{title}</p>
			<p className="text-muted-foreground tabular-nums">
				{[[...new Set(names)].join(", "), t("search.row.peers", { seeders: seeders ?? 0, leechers: leechers ?? 0 }), remake && t("search.row.remake")]
					.filter(Boolean)
					.join(" · ")}
			</p>
			{(magnet || page) && (
				<div className="flex flex-wrap gap-1.5">
					{magnet && (
						<button type="button" onClick={(): void => void copy(magnet)} className={BUTTON}>
							{copied ? (
								<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
							) : (
								<LinkSimpleIcon aria-hidden weight="bold" className="size-3.5" />
							)}
							<span role="status">{t(copied ? "series.releases.copied" : "series.releases.copy")}</span>
						</button>
					)}
					{page && (
						<button type="button" onClick={(): void => void openUrl(page).catch(() => undefined)} className={BUTTON}>
							<ArrowSquareOutIcon aria-hidden weight="bold" className="size-3.5" />
							{t("series.releases.page")}
						</button>
					)}
				</div>
			)}
		</div>
	);
}
