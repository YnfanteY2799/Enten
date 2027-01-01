import type { ForYouPage } from "./useForYou.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/** What every card of the page does. */
export type PickActions = Pick<ForYouPage, "plan" | "dismiss" | "planning"> & {
	mode: Mode;
	/** Opens the page of the series, also of one that has no row here yet. */
	open: (series: SeriesCard) => void;
	/** The `seriesKey` of the one that is being opened. */
	opening: string | null;
};
