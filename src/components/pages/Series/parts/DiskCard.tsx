import { DownloadSimpleIcon, HardDrivesIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CARD, PRIMARY } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * How much of the series is on this computer, and *Get missing* for the rest.
 *
 * @example
 * ```tsx
 * <DiskCard page={page} onGetMissing={() => setGetting(true)} />
 * ```
 */
export default function DiskCard({ page, onGetMissing }: { page: SeriesPageModel; onGetMissing: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, units, volumes, specials, missing, releasesState } = page;
	const { bytes, extras, counted } = detail;
	const ids = [...units, ...volumes, ...specials].flatMap(({ file }) => (file && !file.missing ? [file.id] : []));
	const files = new Set([...ids, ...extras.flatMap((file) => (file.missing ? [] : [file.id]))]).size;

	return (
		<section aria-labelledby="series-disk" className={cn(CARD, "flex flex-col gap-3 p-4")}>
			<div>
				<h2 id="series-disk" className="flex items-center gap-2.5 text-[14.5px] font-semibold">
					<HardDrivesIcon aria-hidden weight="bold" className="size-4 text-muted-foreground" />
					{t("series.disk")}
				</h2>
				<p className="mt-1 text-[14px] text-foreground/80 tabular-nums">
					{files === 0 ? t("series.disk.none") : t("series.disk.some", { size: formatSizeBytes(bytes), count: files })}
				</p>
			</div>
			{missing.length > 0 && releasesState !== "off" && (
				<button type="button" onClick={onGetMissing} className={cn(FOCUS_RING, PRIMARY, "h-10 justify-center text-[14px]")}>
					<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
					{t("series.missing.get", { kind: counted, count: missing.length })}
				</button>
			)}
		</section>
	);
}
