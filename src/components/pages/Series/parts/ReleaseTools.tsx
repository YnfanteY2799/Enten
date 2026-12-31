import { MENU_ITEM, MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import SourcePicker from "@/components/pages/Search/parts/SourcePicker.tsx";
import { RELEASE_SORTS, type ReleaseSort } from "../utils/releaseSort.ts";
import { QUALITIES, type ReleaseQuality } from "../utils/releases.ts";
import { SortAscendingIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

type ReleaseToolsProps = {
	page: SeriesPageModel /** How many there are to put in order. */;
	count: number;
	sort: ReleaseSort;
	onSort: (sort: ReleaseSort) => void;
};

/**
 * Over the releases: the quality, the sources to ask, and the order. All in one row, whatever is picked: the sources take the room that is left.
 *
 * @example
 * ```tsx
 * <ReleaseTools page={page} count={12} sort="best" onSort={setSort} />
 * ```
 */
export default function ReleaseTools({ page, count, sort, onSort }: ReleaseToolsProps): ReactNode {
	const { detail, quality, setQuality, sources, onlySources, setOnlySources } = page;

	// Hooks
	const t = useT();

	// Constants
	const name = `${t("series.sort")}: ${t(`series.releases.sort.${sort}`)}`;

	return (
		<div data-release-tools className="@container px-2.5 pb-2">
			<div className="flex items-center gap-1.5">
				<Segmented<ReleaseQuality>
					size="xs"
					value={quality}
					className="shrink-0"
					onValueChange={setQuality}
					aria-label={t("series.releases.quality")}
					options={QUALITIES[detail.mode].map((value) => ({ value, label: t(`series.quality.${value}`) }))}
				/>
				{sources.length > 1 ? (
					<SourcePicker short sources={sources} sourceFilter={onlySources} onSourcesChange={setOnlySources} />
				) : (
					<span className="flex-1" />
				)}
				{count > 1 && (
					<Menu.Root modal={false}>
						<Menu.Trigger
							title={name}
							aria-label={name}
							data-release-sort
							className={cn(
								FOCUS_RING,
								"grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-foreground/8 data-popup-open:bg-foreground/10",
								sort === "best" ? "text-foreground/60 hover:text-foreground" : "bg-primary/12 text-primary",
							)}
						>
							<SortAscendingIcon aria-hidden weight="bold" className="size-4" />
						</Menu.Trigger>
						<Menu.Portal>
							<Menu.Positioner align="end" sideOffset={6} collisionPadding={8} className="z-50 outline-none">
								<Menu.Popup className={MENU_POPUP}>
									<Menu.RadioGroup value={sort} onValueChange={(next: ReleaseSort): void => onSort(next)}>
										{RELEASE_SORTS.map((value) => (
											<Menu.RadioItem key={value} value={value} closeOnClick className={cn(MENU_ITEM, "justify-between")}>
												{t(`series.releases.sort.${value}`)}
												<Menu.RadioItemIndicator className="size-1.5 shrink-0 rounded-full bg-foreground" />
											</Menu.RadioItem>
										))}
									</Menu.RadioGroup>
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
				)}
			</div>
		</div>
	);
}
