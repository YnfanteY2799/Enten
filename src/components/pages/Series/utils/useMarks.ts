import { LIBRARY_KEY, seriesDetailOptions, seriesSetSkip, unitsSetMarker, type Unit, type UnitMarker } from "@/api/Library/index.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { MARKERS } from "./marks.ts";

import type { SeriesPageModel } from "./useSeriesPage.ts";

export type Marks = {
	/** `null` takes the mark away. With an Undo. */
	mark: (units: ReadonlyArray<Unit>, marker: UnitMarker | null) => void;
	/** Filler and recaps of this series are passed over. */
	skips: boolean;
	setSkips: (on: boolean) => void;
};

/**
 * What the user says the episodes of a series are, and whether filler and recaps are passed over (F27, F76).
 *
 * @example
 * ```ts
 * const { mark, skips, setSkips } = useMarks(page);
 * ```
 */
export default function useMarks({ detail }: Pick<SeriesPageModel, "detail">): Marks {
	const { mode, series, skipFiller } = detail;
	const seriesId = series.seriesId ?? 0;

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: prefs } = useSettingsSlice("filler");

	// Functions
	function failed(cause: unknown): void {
		showToast({ key: "marks", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	/** On the page at once. What is next and what is missing follow with the answer. */
	function show(markers: ReadonlyMap<number, UnitMarker | null>): void {
		client.setQueryData(
			seriesDetailOptions(mode, seriesId).queryKey,
			(prev) => prev && { ...prev, units: prev.units.map((unit) => (markers.has(unit.id) ? { ...unit, marker: markers.get(unit.id) ?? null } : unit)) },
		);
	}

	async function save(units: ReadonlyArray<Unit>, marker: UnitMarker | null): Promise<void> {
		show(new Map(units.map(({ id }) => [id, marker])));
		await unitsSetMarker(
			units.map(({ id }) => id),
			marker,
		).catch(failed);
	}

	/** All marks at once: no episode is in two of them, and each `save` tells of its own failure. */
	async function putBack(units: ReadonlyArray<Unit>): Promise<void> {
		await Promise.all(
			[null, ...MARKERS].map(async (marker) => {
				const same = units.filter((unit) => unit.marker === marker);
				if (same.length > 0) await save(same, marker);
			}),
		);
	}

	function mark(units: ReadonlyArray<Unit>, marker: UnitMarker | null): void {
		const changed = units.filter((unit) => unit.marker !== marker);
		if (changed.length === 0) return;
		void save(changed, marker);
		showToast({
			key: "marks",
			text: t("series.marks.did", { kind: marker ?? "none", count: changed.length, n: changed[0]?.number ?? 0 }),
			undo: () => void putBack(changed),
		});
	}

	function setSkips(on: boolean): void {
		const skip = on === prefs.skip ? null : on;
		client.setQueryData(seriesDetailOptions(mode, seriesId).queryKey, (prev) => prev && { ...prev, skipFiller: skip });
		void seriesSetSkip(seriesId, skip).catch(failed);
	}

	return { mark, skips: skipFiller ?? prefs.skip, setSkips };
}
