import { RELEASES_KEY, seriesReleasesOptions, unitReleasesOptions } from "./releases.ts";
import { isAsked } from "@/components/pages/Sources/utils/index.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { readIds, writeIds } from "@/utils/functions/flags.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { ownedOf } from "./owned.ts";
import { useState } from "react";

import type { SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { SeriesPageModel } from "./useSeriesPage.ts";

type ReleasePickerOptions = {
	detail: SeriesDetail;
	/** What the releases are of. `null`: all of the series. */
	selected: Unit | null;
};

type UseReleasePicker = Pick<
	SeriesPageModel,
	"sources" | "onlySources" | "setOnlySources" | "allReleases" | "seriesReleases" | "mine" | "releasesState" | "askAgain"
> & {
	/** There is a source to ask. */
	asks: boolean;
};

const LEAST_ASKING_MS = 900;

/**
 * The releases the sources list for the unit that is picked, and which sources are asked.
 *
 * @example
 * ```ts
 * const { allReleases, releasesState, askAgain } = useReleasePicker({ detail, selected });
 * ```
 */
export default function useReleasePicker({ detail, selected }: ReleasePickerOptions): UseReleasePicker {
	const { mode, counted, series } = detail;
	const seriesId = series.seriesId ?? 0;

	// State
	const [kept, setKept] = useState<ReadonlyArray<string>>(() => readIds(`enten.series.sources.${mode}`));
	const [asking, setAsking] = useState<boolean>(false);

	// Hooks
	const client = useQueryClient();
	const { data: installed } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const sources = (installed ?? []).filter(isAsked);
	// One that was removed or switched off is not waited for. When none of them is left, all are asked again.
	const only = kept.filter((id) => sources.some((source) => source.id === id));
	const asks = isTauriRuntime() && sources.length > 0;

	// Dependant Hooks
	const forUnit = useQuery({
		...unitReleasesOptions(client, detail, selected ?? { kind: counted, number: 0, volume: null }, only),
		enabled: asks && selected !== null,
	});
	// A manga that still comes out has no known chapters: then the picker shows all there is.
	const forSeries = useQuery({ ...seriesReleasesOptions(detail, only), enabled: asks });

	// Constants
	const found = selected === null ? forSeries : forUnit;
	const allReleases = found.data ?? [];

	// Functions
	function setOnlySources(ids: ReadonlyArray<string>): void {
		setKept(ids);
		writeIds(`enten.series.sources.${mode}`, ids);
		// What is still being asked is not wanted any more, and the new questions would wait behind it at the same sites.
		void client.cancelQueries({ queryKey: [RELEASES_KEY, mode, seriesId] });
	}

	async function askAgain(): Promise<void> {
		if (asking) return;
		setAsking(true);
		// Shorter than this it would be a flash, and nobody would know that it asked.
		const least = new Promise((resolve) => {
			window.setTimeout(resolve, LEAST_ASKING_MS);
		});
		await forSeries.refetch();
		if (selected !== null) await forUnit.refetch();
		await least;
		setAsking(false);
	}

	function stateOf(): UseReleasePicker["releasesState"] {
		if (!asks) return "off";
		if (asking) return "asking";
		if (found.isError) return "failed";
		return found.isPending ? "asking" : "ready";
	}

	return {
		asks,
		sources,
		onlySources: only,
		setOnlySources,
		allReleases,
		seriesReleases: forSeries.data ?? [],
		mine: ownedOf(allReleases, [...(selected?.file ? [selected.file] : []), ...detail.extras]),
		releasesState: stateOf(),
		askAgain: () => void askAgain(),
	};
}
