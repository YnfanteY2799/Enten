import { InfoIcon } from "@phosphor-icons/react";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import FoldCard from "./FoldCard.tsx";
import { aboutRows, yourRows } from "../utils/detailRows.ts";
import DiskFacts from "./DiskFacts.tsx";
import FactRows from "./FactRows.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";
import type { ReactNode } from "react";

type DetailCardProps = { page: SeriesPageModel; side: SideColumn; onGetMissing: () => void };

/**
 * *Detailed info*: what of the series is on this computer, with *Get missing* and its folder; the facts of the series; and your time with it.
 *
 * @example
 * ```tsx
 * <DetailCard page={page} side={side} onGetMissing={() => setGetting(true)} />
 * ```
 */
export default function DetailCard({ page, side, onGetMissing }: DetailCardProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const { detail, item, units, volumes, specials } = page;
	const { bytes, extras } = detail;
	const files = [...new Map([...units, ...volumes, ...specials].flatMap(({ file }) => (file && !file.missing ? [[file.id, file] as const] : []))).values()];
	const count = files.length + extras.filter((file) => !file.missing && !files.some(({ id }) => id === file.id)).length;

	return (
		<FoldCard id="details" side={side} icon={InfoIcon} title={t("series.info")} summary={count === 0 ? undefined : formatSizeBytes(bytes)}>
			<div className="flex flex-col gap-5">
				<DiskFacts page={page} files={files} count={count} onGetMissing={onGetMissing} />
				<FactRows title={t("series.info.about")} rows={aboutRows(page, words)} />
				{item && <FactRows title={t("series.info.yours")} rows={yourRows(item, words)} />}
			</div>
		</FoldCard>
	);
}
