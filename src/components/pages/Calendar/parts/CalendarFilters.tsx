import { FORMAT_NAMES, type CalendarFormat, type CalendarView } from "../utils/shown.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { PatchParams } from "@/utils/hooks/useUrlParams.ts";
import type { CalendarList } from "@/api/Rules/index.ts";
import type { ReactNode } from "react";

type CalendarFiltersProps = {
	view: CalendarView;
	views: ReadonlyArray<CalendarView>;
	list: CalendarList;
	lists: ReadonlyArray<CalendarList>;
	format: CalendarFormat;
	/** Those that something shown is of. `null` where a series has no format to choose by. */
	formats: ReadonlySet<CalendarFormat> | null;
	patch: PatchParams;
};

/**
 * How the Calendar is drawn, whose series, and of which format. All of it is kept in the address.
 *
 * @example
 * ```tsx
 * <CalendarFilters view={view} views={VIEWS} list="mine" lists={LISTS} format="any" formats={formats} patch={patchParams} />
 * ```
 */
export default function CalendarFilters({ view, views, list, lists, format, formats, patch }: CalendarFiltersProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-calendar-filters className="flex flex-wrap items-center gap-x-3 gap-y-3 pr-12">
			<Segmented<CalendarView>
				value={view}
				aria-label={t("calendar.view")}
				options={views.map((value) => ({ value, label: t(`calendar.view.${value}`) }))}
				onValueChange={(next): void => patch({ view: next === "timeline" ? null : next, step: null })}
			/>
			<Segmented<CalendarList>
				value={list}
				aria-label={t("calendar.list")}
				options={lists.map((value) => ({ value, label: t(`calendar.list.${value}`) }))}
				onValueChange={(next): void => patch({ list: next === "mine" ? null : next })}
			/>
			{formats && (
				<Segmented<CalendarFormat>
					value={format}
					aria-label={t("calendar.format")}
					options={FORMAT_NAMES.map((value) => ({
						value,
						label: t(`calendar.format.${value}`),
						disabled: value !== "any" && value !== format && !formats.has(value),
					}))}
					onValueChange={(next): void => patch({ format: next === "any" ? null : next })}
				/>
			)}
		</div>
	);
}
