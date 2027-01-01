import { MoreButton } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { FoldButton } from "./FoldCard.tsx";
import UnitMenu from "./UnitMenu.tsx";
import { EYEBROW } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type ReleasesHeaderProps = {
	page: SeriesPageModel;
	side: SideColumn;
	/** What the releases are of. */
	name: string;
	onShare: (file: LibraryFile) => void;
};

/**
 * The top of *Release options*: how many there are and of what, *Ask again*, and the menu of the one that is picked.
 *
 * @example
 * ```tsx
 * <ReleasesHeader page={page} side={side} name="Episode 9" onShare={setSharing} />
 * ```
 */
export default function ReleasesHeader({ page, side, name, onShare }: ReleasesHeaderProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { selected, releases, releasesState, askAgain } = page;
	const title = selected && page.titleOf(selected);
	const asking = releasesState === "asking";

	return (
		<header className="flex flex-wrap items-center gap-x-2 gap-y-2.5 px-2.5 pt-2 pb-2">
			<div className="min-w-0 flex-1">
				<h2 id="series-releases-title" className={EYEBROW}>
					{t("series.releases")}
					{releasesState === "ready" && releases.length > 0 && <span className="tabular-nums"> · {releases.length}</span>}
				</h2>
				<p className="truncate font-heading text-[19px] font-semibold">{name}</p>
				{title && (
					<p title={title} className="truncate text-[13px] text-muted-foreground">
						{title}
					</p>
				)}
			</div>
			<div className="flex items-center">
				{releasesState !== "off" && (
					<button
						type="button"
						onClick={askAgain}
						aria-disabled={asking}
						title={t("series.releases.again")}
						aria-label={t("series.releases.again")}
						className={cn(
							FOCUS_RING,
							"grid size-9 place-items-center rounded-full text-foreground/60 hover:bg-foreground/8 hover:text-foreground aria-disabled:text-primary",
						)}
					>
						<RefreshIcon busy={asking} className="size-4" />
					</button>
				)}
				{selected && (
					<MoreButton name={name} busy={false}>
						<UnitMenu page={page} unit={selected} onShare={onShare} />
					</MoreButton>
				)}
				<FoldButton id="releases" side={side} name={t("series.releases")} controls="series-releases-body" />
			</div>
		</header>
	);
}
