import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ReleasesLoading from "./ReleasesLoading.tsx";
import ReleaseList from "./ReleaseList.tsx";
import { Link } from "react-router";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Release } from "../utils/releases.ts";
import type { ReactNode } from "react";

type ReleasesBodyProps = {
	page: SeriesPageModel;
	/** What they are of. */
	name: string;
	shown: ReadonlyArray<Release>;
};

const LINK = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-semibold transition-colors hover:bg-foreground/5",
);

/** Nothing is listed for it, and why that can be. */
function NoReleases({ page, name }: Omit<ReleasesBodyProps, "shown">): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, selected, allReleases, onlySources, setOnlySources } = page;
	const { series } = detail;
	const search = `/Search?q=${encodeURIComponent([series.titleRomaji ?? series.title, selected ? String(selected.number).padStart(2, "0") : ""].join(" ").trim())}`;

	// Functions
	function whyText(): string {
		if (allReleases.length > 0) return "series.releases.noneQuality";
		if (selected?.state === "upcoming") return "series.releases.upcoming";
		return onlySources.length > 0 ? "series.releases.nonePicked" : "series.releases.none";
	}

	return (
		<div className="px-3 pt-1 pb-3 text-[14px] text-foreground/80">
			<p>{t(whyText(), { unit: name })}</p>
			<div className="mt-3 flex flex-wrap gap-2">
				{onlySources.length > 0 && allReleases.length === 0 && (
					<button type="button" onClick={(): void => setOnlySources([])} className={LINK}>
						{t("search.sources.askAll")}
					</button>
				)}
				<Link to={search} className={LINK}>
					<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
					{t("series.more.search")}
				</Link>
			</div>
		</div>
	);
}

/**
 * What the picker of releases has to show: the list, that the sources are asked, or why there is none.
 *
 * @example
 * ```tsx
 * <ReleasesBody page={page} name="Episode 9" shown={shown} />
 * ```
 */
export default function ReleasesBody({ page, name, shown }: ReleasesBodyProps): ReactNode {
	// Hooks
	const t = useT();

	switch (page.releasesState) {
		case "off":
			return (
				<div className="px-3 pt-1 pb-3 text-[14px] text-foreground/80">
					<p>{t("series.releases.off", { mode: page.detail.mode })}</p>
					<Link to="/Sources" className={cn(LINK, "mt-3")}>
						{t("series.releases.sources")}
					</Link>
				</div>
			);
		case "asking":
			return <ReleasesLoading />;
		case "failed":
			return <p className="px-3 pb-3 text-[14px] text-foreground/80">{t("series.releases.failed")}</p>;
		default:
			return page.releases.length > 0 ? <ReleaseList page={page} shown={shown} releases={page.releases} name={name} /> : <NoReleases page={page} name={name} />;
	}
}
