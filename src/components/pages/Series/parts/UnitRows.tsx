import { RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import UnitMenu from "./UnitMenu.tsx";
import { EYEBROW } from "./card.ts";
import UnitRow from "./UnitRow.tsx";

import type { FreshMap } from "../utils/unitFresh.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type UnitRowsProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	label: string;
	fresh?: FreshMap | null;
	onShare: (file: LibraryFile) => void;
};

/**
 * Episodes or chapters as rows with big numbers; chapters under the volume they are in. Two columns where there is
 * room for it. One tab stop, then the arrows.
 *
 * @example
 * ```tsx
 * <UnitRows page={page} units={shown} label="Chapters" onShare={setSharing} />
 * ```
 */
export default function UnitRows({ page, units, label, fresh, onShare }: UnitRowsProps): ReactNode {
	// Hooks
	const t = useT();
	const keys = useShelfKeys(units.length);

	// Constants
	// Only a file's name says which volume a chapter is in, so without one there is nothing to put above the rows.
	// By what is new, chapters of one volume do not stand together.
	const inVolumes = !fresh && page.units.some((unit) => unit.volume !== null);

	return (
		<div className="@container">
			<ul
				ref={keys.ref}
				aria-label={label}
				onKeyDown={keys.onKeyDown}
				className={cn("m-0 grid list-none grid-cols-1 gap-x-6 p-0", !inVolumes && "@min-[84rem]:grid-cols-2")}
			>
				{units.map((unit, index) => {
					const { id, volume } = unit;
					const above = units[index - 1];
					const heading = inVolumes && (!above || above.volume !== volume);
					return (
						<RightClickMenu key={id} row={<li data-unit={id} className="min-w-0" />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
							{heading && (
								<p className={cn(EYEBROW, "px-3 pt-4 pb-1")}>{volume === null ? t("series.noVolume") : t("series.unit", { kind: "volume", n: volume })}</p>
							)}
							<UnitRow page={page} unit={unit} fresh={fresh?.get(id)} stop={index === keys.stop} onStop={(): void => keys.onStop(index)} onShare={onShare} />
						</RightClickMenu>
					);
				})}
			</ul>
		</div>
	);
}
