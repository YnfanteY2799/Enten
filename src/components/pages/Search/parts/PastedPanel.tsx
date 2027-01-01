import { ArrowSquareInIcon, LinkSimpleIcon, MagnetIcon } from "@phosphor-icons/react";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { PastedRun } from "../utils/usePasted.ts";
import type { ReactNode } from "react";

type PastedPanelProps = {
	paste: PastedRun;
	/** Searches the sources for the series of the link. */
	onSearchName: () => void;
};

const QUIET =
	"inline-flex h-9 items-center rounded-full border border-border/80 bg-card/75 px-4 text-[13.5px] font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * Under the search box when there is no search in it but a magnet, a `.torrent` address or a link to a series (F188): what it is, and what to
 * do with it. The button of the box, and Enter, do the first of them.
 *
 * @example
 * ```tsx
 * {paste.pasted && <PastedPanel paste={paste} onSearchName={searchName} />}
 * ```
 */
export default function PastedPanel({ paste, onSearchName }: PastedPanelProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { pasted, busy, error, act } = paste;
	if (pasted === null) return null;
	const isSeries = pasted.kind === "series";
	const Icon = isSeries ? ArrowSquareInIcon : pasted.isMagnet ? MagnetIcon : LinkSimpleIcon;
	const title = isSeries ? t(`search.pasted.${pasted.mode}`, { site: pasted.site }) : t(pasted.isMagnet ? "search.pasted.magnet" : "search.pasted.torrent");

	return (
		<section aria-label={t("search.pasted.label")} className="rounded-[20px] border border-border/70 bg-card/85 p-4">
			<div className="flex items-start gap-3">
				<span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/12 text-primary">
					<Icon weight="duotone" className="size-5" />
				</span>
				<div className="min-w-0 flex-1">
					<p className="text-[14.5px] font-semibold text-foreground">{title}</p>
					{pasted.name !== null && (
						<p title={pasted.name} className="truncate text-[13.5px] text-foreground/80">
							{pasted.name}
						</p>
					)}
					<p className="mt-1 text-[13px] text-muted-foreground">{t(isSeries ? "search.pasted.seriesHint" : "search.pasted.torrentHint")}</p>
				</div>
			</div>
			<FormError className="mt-2 text-[13px]">{error}</FormError>
			<div className="mt-3 flex flex-wrap items-center gap-2 pl-13 max-sm:pl-0">
				<button
					type="button"
					aria-disabled={busy}
					onClick={act}
					className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13.5px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none aria-disabled:opacity-60"
				>
					{t(isSeries ? "search.pasted.open" : "search.pasted.add")}
				</button>
				{isSeries && pasted.name !== null && (
					<button type="button" onClick={onSearchName} className={QUIET}>
						{t("search.pasted.search")}
					</button>
				)}
			</div>
		</section>
	);
}
